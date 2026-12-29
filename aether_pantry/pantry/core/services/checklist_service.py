"""Checklist service - business logic for cross-cutting product checklists."""

from collections import Counter
from datetime import datetime
from typing import Optional

from pantry.core.models import (
    Checklist,
    ChecklistCreate,
    ChecklistUpdate,
    ChecklistWithProducts,
    ProductStatus,
    ProductSummary,
    generate_id,
)
from pantry.core.database import get_db
from pantry.core.services.product_service import ProductService


class ChecklistService:
    """Service for checklist operations."""

    @staticmethod
    def create(checklist: ChecklistCreate) -> Checklist:
        """Create a new checklist with products."""
        checklist_id = generate_id()
        now = datetime.now().isoformat()

        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO checklists (id, name, description, icon, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (checklist_id, checklist.name, checklist.description, checklist.icon, now),
            )

            for product_id in checklist.product_ids:
                conn.execute(
                    "INSERT OR IGNORE INTO checklist_products (checklist_id, product_id) VALUES (?, ?)",
                    (checklist_id, product_id),
                )

        return ChecklistService.get_by_id(checklist_id)

    @staticmethod
    def _load(checklist_id: Optional[str] = None) -> list[ChecklistWithProducts]:
        """Checklists with their products and counts, ordered by name.

        Counts and sorting both use effective_status, so a product whose
        interval has run out counts as low here like everywhere else.
        """
        where, params = ("WHERE id = ?", (checklist_id,)) if checklist_id else ("", ())
        with get_db() as conn:
            rows = conn.execute(
                f"SELECT * FROM checklists {where} ORDER BY name COLLATE NOCASE", params
            ).fetchall()
            members = conn.execute("SELECT checklist_id, product_id FROM checklist_products").fetchall()
        if not rows:
            return []

        products = {p.id: p for p in ProductService.get_all()}
        tier_order = {ProductStatus.OUT: 0, ProductStatus.LOW: 1, ProductStatus.IN_STOCK: 2}

        result = []
        for row in rows:
            own = [
                products[m["product_id"]] for m in members
                if m["checklist_id"] == row["id"] and m["product_id"] in products
            ]
            own.sort(key=lambda p: (tier_order[p.effective_status], p.last_checked))
            counts = Counter(p.effective_status for p in own)
            result.append(ChecklistWithProducts(
                id=row["id"],
                name=row["name"],
                description=row["description"] or "",
                icon=row["icon"],
                created_at=datetime.fromisoformat(row["created_at"]),
                out_count=counts[ProductStatus.OUT],
                low_count=counts[ProductStatus.LOW],
                in_stock_count=counts[ProductStatus.IN_STOCK],
                products=[ProductSummary(**p.model_dump(include=set(ProductSummary.model_fields))) for p in own],
            ))
        return result

    @staticmethod
    def get_by_id(checklist_id: str) -> Optional[Checklist]:
        """Get a checklist by ID, including status counts."""
        return ChecklistService.get_with_products(checklist_id)

    @staticmethod
    def get_all() -> list[Checklist]:
        """Get all checklists with summary status counts, ordered by name."""
        return ChecklistService._load()

    @staticmethod
    def get_with_products(checklist_id: str) -> Optional[ChecklistWithProducts]:
        """Get a checklist with live product status.

        Sort order: out -> low -> in_stock, then by staleness (oldest
        last_checked first) within each tier - same walk order whether
        standing at a market stall or in your own cupboard.
        """
        found = ChecklistService._load(checklist_id)
        return found[0] if found else None

    @staticmethod
    def update(checklist_id: str, update: ChecklistUpdate) -> Optional[Checklist]:
        """Update a checklist."""
        checklist = ChecklistService.get_by_id(checklist_id)
        if not checklist:
            return None

        with get_db() as conn:
            updates = []
            params = []

            if update.name is not None:
                updates.append("name = ?")
                params.append(update.name)
            if update.description is not None:
                updates.append("description = ?")
                params.append(update.description)
            if update.icon is not None:
                updates.append("icon = ?")
                params.append(update.icon)

            if updates:
                params.append(checklist_id)
                conn.execute(
                    f"UPDATE checklists SET {', '.join(updates)} WHERE id = ?",
                    params,
                )

            if update.product_ids is not None:
                conn.execute(
                    "DELETE FROM checklist_products WHERE checklist_id = ?",
                    (checklist_id,),
                )
                for product_id in update.product_ids:
                    conn.execute(
                        "INSERT OR IGNORE INTO checklist_products (checklist_id, product_id) VALUES (?, ?)",
                        (checklist_id, product_id),
                    )

        return ChecklistService.get_by_id(checklist_id)

    @staticmethod
    def add_products(checklist_id: str, product_ids: list[str]) -> int:
        """Add multiple products to a checklist at once. Returns count actually added."""
        if not product_ids:
            return 0

        added = 0
        with get_db() as conn:
            for product_id in product_ids:
                cursor = conn.execute(
                    "INSERT OR IGNORE INTO checklist_products (checklist_id, product_id) VALUES (?, ?)",
                    (checklist_id, product_id),
                )
                added += cursor.rowcount

        return added

    @staticmethod
    def remove_product(checklist_id: str, product_id: str) -> bool:
        """Remove a product from a checklist."""
        with get_db() as conn:
            cursor = conn.execute(
                "DELETE FROM checklist_products WHERE checklist_id = ? AND product_id = ?",
                (checklist_id, product_id),
            )
            return cursor.rowcount > 0

    @staticmethod
    def delete(checklist_id: str) -> bool:
        """Delete a checklist."""
        with get_db() as conn:
            cursor = conn.execute("DELETE FROM checklists WHERE id = ?", (checklist_id,))
            return cursor.rowcount > 0
