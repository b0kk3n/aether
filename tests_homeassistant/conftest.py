"""Fixtures for the Home Assistant integration tests.

These need their own environment, separate from the app's:
    pip install pytest-homeassistant-custom-component
    pytest -c tests_homeassistant/pytest.ini tests_homeassistant
"""

import pytest


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations):
    """Let Home Assistant load custom_components/aether."""
