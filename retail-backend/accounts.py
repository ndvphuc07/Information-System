import argparse
import getpass
import re
import sqlite3

from storage import database, hash_password, initialize

ROLES = (
    "STORE_OWNER",
    "DEMAND_PLANNER",
    "INVENTORY_AND_WAREHOUSE_MANAGER",
    "STORE_STAFF",
)


def main():
    parser = argparse.ArgumentParser(description="Create a local inventory account.")
    parser.add_argument("username")
    parser.add_argument("email")
    parser.add_argument("role", choices=ROLES)
    parser.add_argument("--disabled", action="store_true")
    args = parser.parse_args()
    username = args.username.strip().casefold()
    email = args.email.strip().casefold()
    if not re.fullmatch(r"[a-z0-9_.-]{1,64}", username):
        parser.error("Username must contain 1–64 letters, digits, dots, hyphens or underscores.")
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        parser.error("Enter a valid email address.")
    password = getpass.getpass("Password: ")
    if not 12 <= len(password) <= 1024:
        parser.error("Password must have 12–1024 characters.")
    if password != getpass.getpass("Confirm password: "):
        parser.error("Passwords do not match.")

    initialize()
    try:
        with database() as connection:
            connection.execute(
                """INSERT INTO USER_ACCOUNT (username, email, passwordHash, roleName, isActive)
                   VALUES (?, ?, ?, ?, ?)""",
                (username, email, hash_password(password), args.role, int(not args.disabled)),
            )
    except sqlite3.IntegrityError:
        parser.error("Username or email already exists.")
    print(f"Created {username} ({args.role}).")


if __name__ == "__main__":
    main()
