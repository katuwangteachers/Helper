"""PyInstaller entry point for the standalone Flask application."""

import sys


def main():
    try:
        from backend.run import main as run_app

        run_app()
    except Exception as error:
        if sys.platform == "win32" and getattr(sys, "frozen", False):
            import ctypes

            ctypes.windll.user32.MessageBoxW(
                0,
                str(error),
                "Katuwang could not start",
                0x10 | 0x1000,
            )
            raise SystemExit(1) from error
        raise


if __name__ == "__main__":
    main()
