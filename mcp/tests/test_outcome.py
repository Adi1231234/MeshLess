from meshless_mcp.outcome import succeeded, summary

OK = {"complete": True, "exit_code": 0, "result": "fine"}
FAILED = {"complete": True, "exit_code": 1, "result": "  access\r\n denied\r\n"}
LATE = {"complete": False, "exit_code": None, "result": "Timed out"}
SILENT = {"complete": True, "exit_code": 1, "result": ""}


def test_succeeded_needs_complete_and_code_zero():
    assert succeeded(OK)
    assert not succeeded(FAILED)
    assert not succeeded(LATE)


def test_summary_lists_where_it_worked_and_why_not_elsewhere():
    replies = {"pc-1": OK, "pc-4": OK, "pc-2": FAILED, "pc-3": LATE}
    assert summary(replies, "shown on", "not shown") == (
        "shown on pc-1, pc-4; not shown on pc-2 (access denied), pc-3 (Timed out)")


def test_summary_without_failures_says_only_where():
    assert summary({"pc-1": OK}, "reboot in 5 s on", "failed") == "reboot in 5 s on pc-1"


def test_summary_when_nothing_worked_or_no_reason():
    assert summary({"pc-1": SILENT}, "shown on", "not shown") == "not shown on pc-1 (no reason given)"
    assert summary({}, "shown on", "not shown") == "no PCs given"
