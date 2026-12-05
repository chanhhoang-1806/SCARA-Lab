import sys

from serve import main


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main(["--offline", "--open", *sys.argv[1:]])
