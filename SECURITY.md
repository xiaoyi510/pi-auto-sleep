# Security

Please use [GitHub private vulnerability reporting](https://github.com/xiaoyi510/pi-auto-sleep/security/advisories/new) for security issues in the current release. Include the Pi, Node, OS and terminal versions and a minimal reproduction with synthetic data. Never attach credentials, actual conversation files, full environment dumps or private terminal captures.

The extension runs with the permissions of your Pi process. Install only from a source you trust. Treat the agent directory, saved sessions and the `PI_AUTO_SLEEP_CLI` override as trusted local resources. Sleep is not a screen lock. Anyone with access to the terminal can wake it. Local status data can include session titles and process identifiers.

Wake all sessions before changing installations. If automatic recovery stops, inspect the saved session and working directory before manually reopening it. Avoid running multiple writers on the same session file.
