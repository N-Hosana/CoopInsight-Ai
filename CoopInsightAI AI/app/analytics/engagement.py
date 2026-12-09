"""
Member engagement scoring.

Method, and why
---------------
Engagement has no ground-truth label in this system — nobody has ever marked a
member as "engaged" — so there is nothing to train a classifier against. What is
defensible is a **transparent weighted index** over observable behaviour, with
the weights stated openly so a cooperative manager can argue with them.

Two components, each a plain percentage over the last six months:

  * activityFrequency        — share of the activities the member was invited
                               to (meetings, assemblies, trainings, work days)
                               that they attended
  * contributionConsistency  — share of the months they were a member in which
                               they paid in

These are the cooperative-level measures of the league table and monthly audit
taken member by member, so the screens agree. They used to be scaled against
the cooperative's single most active member, which put most members of a
well-run cooperative "at risk" because one person was exceptional.

A member who was invited to nothing in the window is scored on paying in alone
rather than given zero for attendance — there was nothing to attend.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Any

from .. import features

logger = logging.getLogger(__name__)

MODEL_NAME = "member_engagement_scorer"

# Stated openly so they can be challenged and changed.
WEIGHTS = {
    "activityFrequency": 0.50,
    "contributionConsistency": 0.50,
}


def _band(score: float) -> str:
    if score >= 75:
        return "high"
    if score >= 50:
        return "moderate"
    return "at_risk"


def _window() -> tuple[date, date, list[date]]:
    """
    The months engagement is judged over: the WINDOW_MONTHS ending with the
    month every other screen defaults to (see monthly_audit._default_period),
    so a member's band and the cooperative's figures describe the same months.
    """
    from .monthly_audit import _default_period  # local import: avoids a cycle at load time

    last = _default_period()
    months = [last]
    while len(months) < WINDOW_MONTHS:
        first = months[0]
        months.insert(0, date(first.year - 1, 12, 1) if first.month == 1 else date(first.year, first.month - 1, 1))
    end = date(last.year + 1, 1, 1) if last.month == 12 else date(last.year, last.month + 1, 1)
    return months[0], end - timedelta(days=1), months


def score(cooperative_id: str) -> dict[str, Any]:
    """
    Two plain percentages per member over the last WINDOW_MONTHS months:

      contributionConsistency  share of those months in which the member paid in
                               (counting only months they were already a member)
      activityFrequency        share of the activities they were invited to that
                               they attended

    These are the same two things the league table and monthly audit measure
    for the cooperative as a whole (share of members paying in, share of the
    invited who attended), so a member list and the cooperative's own figures
    cannot tell different stories. They are absolute, not relative to the
    cooperative's most active member: comparing everyone with one outlier put
    most of a well-run cooperative "at risk".
    """
    coop = features.get_cooperative(cooperative_id)
    if coop is None:
        return {"cooperativeId": cooperative_id, "engagement": [], "model_name": MODEL_NAME,
                "note": "Cooperative not found."}

    start, end, months = _window()
    members = features.get_member_engagement_window(cooperative_id, start, end)
    if not members:
        return {"cooperativeId": cooperative_id, "engagement": [], "model_name": MODEL_NAME,
                "note": f"{coop['name']} has no active members on the register."}

    # A month in which the cooperative recorded no contribution from anybody
    # says nothing about any one member — the ledger was not kept that month.
    # Counting it would mark every member down at once.
    kept = features.cooperative_contribution_months(cooperative_id, start, end)
    recorded = [mo for mo in months if mo in kept]

    entries: list[dict[str, Any]] = []
    for m in members:
        joined = m.get("membership_date")
        if isinstance(joined, datetime):
            joined = joined.date()
        # Recorded months in which they were a member (a member who joined last
        # month is not marked down for the months before).
        eligible = [mo for mo in recorded if not joined or _month_end(mo) >= joined]
        paid = min(int(m["months_paid"] or 0), len(eligible))
        contribution = round(paid / len(eligible) * 100.0, 1) if eligible else None

        invited = int(m["invited"] or 0)
        attended = int(m["attended"] or 0)
        activity = round(attended / invited * 100.0, 1) if invited else None

        # Each part counts only where there was something to measure: attendance
        # where the member was invited to something, paying in where the
        # ledger was kept. With neither, the member is not scored.
        parts: dict[str, float] = {}
        if contribution is not None:
            parts["contributionConsistency"] = contribution
        if activity is not None:
            parts["activityFrequency"] = activity
        if not parts:
            continue
        weight = sum(WEIGHTS[k] for k in parts)
        overall = sum(v * WEIGHTS[k] for k, v in parts.items()) / weight

        entries.append({
            "memberId": str(m["id"]),
            "memberName": m["full_name"],
            "activityFrequency": activity if activity is not None else 0.0,
            "activityMeasured": activity is not None,
            "contributionConsistency": contribution if contribution is not None else 0.0,
            "monthsPaid": paid,
            "monthsInWindow": len(eligible),
            "activitiesInvited": invited,
            "activitiesAttended": attended,
            "overallScore": round(overall, 1),
            "band": _band(overall),
        })

    entries.sort(key=lambda e: e["overallScore"], reverse=True)
    label = lambda d: d.strftime("%B %Y")  # noqa: E731
    skipped = [label(mo) for mo in months if mo not in kept]
    note = (
        f"Judged over {label(start)} to {label(end)}: the share of those months each member "
        "paid in, and the share of the activities they were invited to that they attended. "
        "75% or more is high, 50 to 74% moderate, below 50% at risk."
    )
    if skipped:
        note += f" No contributions were recorded for anyone in {', '.join(skipped)}, so those months are not counted."
    if len(entries) < len(members):
        note += f" {len(members) - len(entries)} member(s) had nothing to measure in this period and are not scored."
    return {
        "cooperativeId": cooperative_id,
        "engagement": entries,
        "windowStart": start.isoformat(),
        "windowEnd": end.isoformat(),
        "model_name": MODEL_NAME,
        "note": note,
    }


WINDOW_MONTHS = 6


def _month_end(first: date) -> date:
    nxt = date(first.year + 1, 1, 1) if first.month == 12 else date(first.year, first.month + 1, 1)
    return nxt - timedelta(days=1)


def fit(_parameters: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    There is nothing to learn here — the index is defined, not estimated. What is
    recorded instead is the coverage: the share of members for whom at least one
    component could actually be measured. That is the number that tells you
    whether the score means anything yet.
    """
    coops = features.list_cooperatives()
    total_members = 0
    measurable_members = 0
    coops_with_participation = 0

    for coop in coops:
        members = features.get_member_engagement_features(str(coop["id"]))
        if not members:
            continue
        total_members += len(members)
        participation = sum(int(m["activities_attended"] or 0) for m in members)
        if participation > 0:
            coops_with_participation += 1
        for m in members:
            if (m["activities_attended"] or 0) > 0 or (m["contribution_count"] or 0) > 0:
                measurable_members += 1

    coverage = measurable_members / total_members if total_members else 0.0

    status = "fitted" if coverage > 0 else "insufficient_data"
    note = (
        "Engagement is a transparent weighted index, not a learned model, so "
        "'coverage' (share of members with at least one measurable component) is "
        "reported instead of accuracy."
    )
    if coverage == 0:
        note = (
            "No member has any recorded activity attendance or contribution, so the "
            "index cannot be computed. Record activity_participants rows to enable it."
        )

    return {
        "name": MODEL_NAME,
        "method": "transparent weighted index, cohort-relative normalisation",
        "params": {"weights": WEIGHTS},
        "metrics": {
            "headline": "coverage",
            "coverage": round(coverage, 4),
            "members": total_members,
            "cooperatives_with_participation": coops_with_participation,
        },
        "observations": total_members,
        "status": status,
        "note": note,
    }
