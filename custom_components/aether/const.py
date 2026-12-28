"""Constants for the Aether integration."""

from datetime import timedelta

DOMAIN = "aether"

DEFAULT_PORT = 8099
SCAN_INTERVAL = timedelta(minutes=1)

# Home Assistant names an add-on's host after a hash of the repository URL it
# was installed from. These are the likely ones, used to prefill the setup form.
HOST_CANDIDATES = (
    "64c85a7e-aether",  # https://github.com/b0kk3n/aether
    "bb2bd785-aether",  # https://github.com/b0kk3n/aether.git
    "local-aether",  # copied into the local add-ons folder
)
