from meshless_mcp.outcome import succeeded, summary

OK = {"complete": True, "exit_code": 0, "result": "fine"}
FAILED = {"complete": True, "exit_code": 1, "result": "  denied\r\n"}
LATE = {"complete": False, "exit_code": None, "result": "Timed out"}


def test_succeeded_needs_complete_and_code_zero():
    assert succeeded(OK)
    assert not succeeded(FAILED)
    assert not succeeded(LATE)


def test_summary_lists_where_it_worked_and_why_not_elsewhere():
    replies = {"pc-1": OK, "pc-2": FAILED, "pc-3": LATE}
    assert summary(replies, "shown on", "not shown") == (
        "shown on ['pc-1']; not shown: {'pc-2': 'denied', 'pc-3': 'Timed out'}")


def test_summary_without_failures_says_only_where():
    assert summary({"pc-1": OK}, "reboot in 5 s on", "failed") == "reboot in 5 s on ['pc-1']"
