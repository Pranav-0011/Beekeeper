"""Baseline Honey Chain schema + Phase A traceability & governance tables

Revision ID: 0001_baseline_phase_a
Revises:
Create Date: 2026-12-04

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

from app.database import Base
import app.models  # noqa: F401

revision: str = "0001_baseline_phase_a"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _ensure_column(inspector, table_name: str, col: sa.Column) -> None:
    existing = {c["name"] for c in inspector.get_columns(table_name)}
    if col.name not in existing:
        op.add_column(table_name, col)


def upgrade() -> None:
    bind = op.get_bind()
    # Create any missing tables cleanly on both fresh PostgreSQL and existing SQLite DBs
    Base.metadata.create_all(bind=bind, checkfirst=True)

    inspector = sa.inspect(bind)
    if inspector.has_table("users"):
        _ensure_column(inspector, "users", sa.Column("email_verification_token_hash", sa.String(255), nullable=True))
        _ensure_column(inspector, "users", sa.Column("email_verification_expires_at", sa.DateTime(), nullable=True))
        _ensure_column(inspector, "users", sa.Column("verified_at", sa.DateTime(), nullable=True))
        _ensure_column(inspector, "users", sa.Column("oauth_provider", sa.String(50), nullable=True))
        _ensure_column(inspector, "users", sa.Column("oauth_subject_id", sa.String(255), nullable=True))

    if inspector.has_table("honey_batches"):
        _ensure_column(inspector, "honey_batches", sa.Column("assigned_processor_id", sa.Integer(), nullable=True))
        _ensure_column(inspector, "honey_batches", sa.Column("assigned_distributor_id", sa.Integer(), nullable=True))
        _ensure_column(
            inspector,
            "honey_batches",
            sa.Column("unit_of_measurement", sa.String(20), nullable=False, server_default="kg"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for tbl in ["distribution_records", "qr_codes", "blockchain_transactions", "quality_reports"]:
        if inspector.has_table(tbl):
            op.drop_table(tbl)
