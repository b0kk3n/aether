"""Grocery list service - the hero feature: add anything, anytime.

Each line is either linked (matches an existing product by name) or free
text. Matching is resolved once, at add time, via a case-insensitive exact
match - never fuzzy/substring, and never re-resolved later even if a
matching product is created afterward.
"""

import json
from datetime import datetime, timedelta
from typing import Optional

from pantry.core.models import (
    GroceryListItem,
    Product,
    generate_id,
)
from pantry.core.database import get_db
from pantry.core.services.product_service import ProductService

# How long a checked-off line can be brought back
UNDO_WINDOW = timedelta(days=1)


class GroceryListService:
    """Service for the live grocery/to-buy list."""

    @staticmethod
    def _row_to_item(row, product: Optional[Product]) -> GroceryListItem:
        return GroceryListItem(
            id=row["id"],
            raw_text=row["raw_text"],
            product_id=row["product_id"],
            linked_product_name=product.name if product else None,
            linked_product_status=product.status if product else None,
            linked_product_effective_status=product.effective_status if product else None,
            created_at=datetime.fromisoformat(row["created_at"]),
        )

    @staticmethod
    def add_item(raw_text: str) -> GroceryListItem:
        """Add a line to the grocery list, resolving a product match now.

        If the product or the exact text is already on the list, that line is
        returned instead of a second one.
        """
        return GroceryListService._add(raw_text, ProductService.find_by_name(raw_text))

    @staticmethod
    def _add(raw_text: str, product: Optional[Product]) -> GroceryListItem:
        raw_text = raw_text.strip()
        product_id = product.id if product else None

        with get_db() as conn:
            existing = conn.execute(
                """
                SELECT id FROM grocery_list_items
                WHERE checked_off_at IS NULL
                  AND (product_id = ? OR (product_id IS ? AND raw_text = ? COLLATE NOCASE))
                """,
                (product_id, product_id, raw_text),
            ).fetchone()
            item_id = existing["id"] if existing else generate_id()
            if not existing:
                conn.execute(
                    """
                    INSERT INTO grocery_list_items (id, raw_text, product_id, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (item_id, raw_text, product_id, datetime.now().isoformat()),
                )

        return GroceryListService.get_by_id(item_id)

    @staticmethod
    def get_by_id(item_id: str) -> Optional[GroceryListItem]:
        """A line that is still on the list. Checked-off lines aren't."""
        with get_db() as conn:
            row = conn.execute(
                "SELECT * FROM grocery_list_items WHERE id = ? AND checked_off_at IS NULL", (item_id,)
            ).fetchone()
        if not row:
            return None

        product = ProductService.get_by_id(row["product_id"]) if row["product_id"] else None
        return GroceryListService._row_to_item(row, product)

    @staticmethod
    def get_all() -> list[GroceryListItem]:
        """All current lines, oldest first."""
        with get_db() as conn:
            rows = conn.execute(
                "SELECT * FROM grocery_list_items WHERE checked_off_at IS NULL ORDER BY created_at"
            ).fetchall()

        products = {p.id: p for p in ProductService.get_all()}
        return [GroceryListService._row_to_item(row, products.get(row["product_id"])) for row in rows]

    @staticmethod
    def check_off(item_id: str) -> bool:
        """Check off a line, which takes it off the list.

        Linked: also puts the product back in stock and restarts its interval,
        the same as ProductService.set_status(IN_STOCK). The line stays in the
        database for a day so undo_check_off() can bring it back - the grocery
        list is a live queue, not a purchase log. Checking off twice is fine.
        """
        now = datetime.now()
        with get_db() as conn:
            conn.execute(
                "DELETE FROM grocery_list_items WHERE checked_off_at < ?", ((now - UNDO_WINDOW).isoformat(),)
            )
            line = conn.execute("SELECT * FROM grocery_list_items WHERE id = ?", (item_id,)).fetchone()
            if not line:
                return False
            if line["checked_off_at"]:
                return True

            undo_state = None
            product = conn.execute("SELECT * FROM products WHERE id = ?", (line["product_id"],)).fetchone()
            if product:
                restocked_at, log_id = ProductService.restock(conn, product["id"])
                undo_state = json.dumps({
                    "status": product["status"],
                    "last_checked": product["last_checked"],
                    "vacation_offset_days": product["vacation_offset_days"],
                    "restocked_at": restocked_at,
                    "restock_log_id": log_id,
                })
            conn.execute(
                "UPDATE grocery_list_items SET checked_off_at = ?, undo_state = ? WHERE id = ?",
                (now.isoformat(), undo_state, item_id),
            )

        return True

    @staticmethod
    def undo_check_off(item_id: str) -> Optional[GroceryListItem]:
        """Put a checked-off line back, with its product as it was before.

        A product that was changed after the check-off keeps that change.
        """
        with get_db() as conn:
            line = conn.execute("SELECT * FROM grocery_list_items WHERE id = ?", (item_id,)).fetchone()
            if not line:
                return None
            if line["undo_state"]:
                before = json.loads(line["undo_state"])
                conn.execute(
                    """
                    UPDATE products SET status = ?, last_checked = ?, vacation_offset_days = ?
                    WHERE id = ? AND status = 'in_stock' AND last_checked = ?
                    """,
                    (before["status"], before["last_checked"], before["vacation_offset_days"],
                     line["product_id"], before["restocked_at"]),
                )
                conn.execute("DELETE FROM restock_log WHERE id = ?", (before["restock_log_id"],))
            conn.execute(
                "UPDATE grocery_list_items SET checked_off_at = NULL, undo_state = NULL WHERE id = ?", (item_id,)
            )

        return GroceryListService.get_by_id(item_id)

    @staticmethod
    def delete_item(item_id: str) -> bool:
        """Remove a line without triggering the linked-product effect (typo/changed mind)."""
        with get_db() as conn:
            cursor = conn.execute("DELETE FROM grocery_list_items WHERE id = ?", (item_id,))
            return cursor.rowcount > 0

    @staticmethod
    def add_from_product(product_id: str) -> Optional[GroceryListItem]:
        """One-tap 'add to list' for a needing-attention product."""
        product = ProductService.get_by_id(product_id)
        if not product:
            return None
        return GroceryListService._add(product.name, product)
