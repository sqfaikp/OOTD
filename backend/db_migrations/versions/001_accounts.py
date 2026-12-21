"""Original SQLite schema, with portable PostgreSQL defaults."""

from alembic import op

from app.schema_v1 import SCHEMA

revision = "001"
down_revision = None


def upgrade():
    sql = SCHEMA.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY")
    sql = sql.replace("DEFAULT (date('now'))", "DEFAULT (CURRENT_DATE::text)")
    sql = sql.replace("DEFAULT CURRENT_TIMESTAMP", "DEFAULT (CURRENT_TIMESTAMP::text)")
    for statement in sql.split(";"):
        if statement.strip():
            op.execute(statement)
