"""
Standalone Optional Demo Seed Script for UYOL Task Management & WhatsApp Bot.
SAFE BY DESIGN:
  - ONLY inserts demo rows into the new tasks* tables (never touches users, employee_tasks, trips, bookings, etc.).
  - Idempotent: checks existing titles before inserting so re-running never creates duplicates.

Usage (inside uyol-mail-api container):
  python /opt/uyol-mailserver/mail-api/scripts/seed_tasks_demo.py
"""

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import get_conn
from app.tasks_schema import ensure_tasks_schema, get_team_directory, next_task_code


def main() -> None:
    ensure_tasks_schema()
    team = get_team_directory()
    if not team:
        print("Komanda üzvü tapılmadı — seed dayandırıldı.")
        return

    admin_id = next((m["id"] for m in team if m["taskRole"] == "admin"), team[0]["id"])
    emp_ids = [m["id"] for m in team if m["taskRole"] == "employee"] or [admin_id]
    mgr_ids = [m["id"] for m in team if m["taskRole"] == "manager"] or [admin_id]

    now = datetime.now(timezone.utc)
    demo_tasks = [
        {
            "title": "Sürücü sənədlərinin yoxlanılması prosesini sürətləndirmək",
            "description": "Yeni qeydiyyatdan keçən sürücülərin sənədlərinin 2 saat ərzində təsdiqlənməsi üçün yoxlama siyahısını yeniləmək.",
            "status": "in_progress",
            "priority": "urgent",
            "deadline": now + timedelta(hours=18),
            "category": "Sürücü dəstəyi",
            "assignees": [emp_ids[0]],
            "tags": ["sürücü", "operativ"],
            "checklist": ["Yeni sənəd şablonunu yoxla", "Dəstək komandasına təlimat göndər"],
            "source": "whatsapp",
        },
        {
            "title": "uyol.app landing səhifəsində App Store linklərini yeniləmək",
            "description": "Yeni versiya çıxışı ilə bağlı yükləmə düymələrinin UTM parametrlərini yoxlamaq.",
            "status": "in_review",
            "priority": "high",
            "deadline": now + timedelta(days=2),
            "category": "Landing",
            "assignees": [mgr_ids[0]],
            "tags": ["landing", "mobil"],
            "checklist": ["iOS linkini test et", "Android linkini test et"],
            "source": "web",
        },
        {
            "title": "Bakı–Gəncə bağlama daşınması kampaniyası",
            "description": "Sosial media elanları və sürücü bildiriş mətnlərinin hazırlanması.",
            "status": "new",
            "priority": "medium",
            "deadline": now + timedelta(days=5),
            "category": "Marketinq",
            "assignees": [emp_ids[-1]],
            "tags": ["marketinq", "bağlama"],
            "checklist": ["Banner dizaynı təsdiqlə", "Push mətni yaz"],
            "source": "web",
        },
        {
            "title": "Gecikmiş müştəri müraciətinin bağlanması",
            "description": "Bağlama çatdırılma vaxtı ilə bağlı müştəri sorğusuna cavab vermək.",
            "status": "waiting",
            "priority": "high",
            "deadline": now - timedelta(hours=6),
            "category": "Əməliyyat",
            "assignees": [emp_ids[0]],
            "tags": ["dəstək"],
            "checklist": ["Sürücü ilə əlaqə saxla", "Müştəriyə geri dönüş et"],
            "source": "whatsapp",
        },
        {
            "title": "Məxfilik siyasəti sənədinin hüquqi yoxlanışı",
            "description": "Cookie-siz analitika bəndinin hüquq şöbəsi tərəfindən təsdiqi.",
            "status": "completed",
            "priority": "low",
            "deadline": now - timedelta(days=1),
            "category": "Hüquqi",
            "assignees": [admin_id],
            "tags": ["hüquqi"],
            "checklist": ["Mətnə baxış", "Yekun təsdiq"],
            "source": "web",
        },
    ]

    inserted = 0
    with get_conn() as conn:
        with conn.cursor() as cur:
            for item in demo_tasks:
                cur.execute("SELECT id FROM tasks WHERE title = %s AND deleted_at IS NULL", (item["title"],))
                if cur.fetchone():
                    continue
                code = next_task_code(cur)
                completed_at = now - timedelta(hours=12) if item["status"] == "completed" else None
                cur.execute(
                    """
                    INSERT INTO tasks (code, title, description, status, priority, deadline, category, created_by, source, completed_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        code, item["title"], item["description"], item["status"], item["priority"],
                        item["deadline"], item["category"], admin_id, item["source"], completed_at,
                    ),
                )
                tid = cur.fetchone()[0]
                for aid in item["assignees"]:
                    cur.execute(
                        "INSERT INTO task_assignees (task_id, employee_id, assigned_by) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                        (tid, aid, admin_id),
                    )
                for idx, chk in enumerate(item["checklist"]):
                    cur.execute(
                        "INSERT INTO task_checklist_items (task_id, title, is_done, position) VALUES (%s, %s, %s, %s)",
                        (tid, chk, item["status"] == "completed", idx),
                    )
                for tname in item["tags"]:
                    cur.execute(
                        "INSERT INTO task_tags (name) VALUES (%s) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
                        (tname,),
                    )
                    tag_id = cur.fetchone()[0]
                    cur.execute("INSERT INTO task_tag_links (task_id, tag_id) VALUES (%s, %s) ON CONFLICT DO NOTHING", (tid, tag_id))
                cur.execute(
                    "INSERT INTO task_activity_log (task_id, actor_id, action, new_value, source) VALUES (%s, %s, 'created', %s, %s)",
                    (tid, admin_id, item["title"], item["source"]),
                )
                inserted += 1

    print(f"Seed tamamlandı: {inserted} yeni demo tapşırıq əlavə edildi.")


if __name__ == "__main__":
    main()
