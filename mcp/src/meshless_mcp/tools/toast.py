"""A notification on the screen of whoever is at a PC."""

from ..app import mcp
from ..outcome import summary
from ..remote import b64
from ..run import QUICK_SECONDS, run_many

# Windows shows a notification only for an app it knows, so it goes out under PowerShell's own
# app id, present on every PC. The texts travel as base64: no quote in them can break the script.
_TOAST = """\
$text = {{ param($b64) [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) }}
$title = [Security.SecurityElement]::Escape((& $text '{title}'))
$message = [Security.SecurityElement]::Escape((& $text '{message}'))
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'>" +
  "<text>$title</text><text>$message</text></binding></visual></toast>")
$app = '{{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}}\\WindowsPowerShell\\v1.0\\powershell.exe'
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($toast)
"""


@mcp.tool()
async def device_toast(devices: list[str], message: str, title: str = "MeshLess") -> str:
    """Show a notification on the screen of whoever is signed in at each PC.

    Harmless and fine to use without asking first. It needs someone signed in; on a locked
    screen it waits in the notification center. Returns where it was shown and where not.
    """
    script = _TOAST.format(title=b64(title), message=b64(message))
    replies = await run_many(devices, script, QUICK_SECONDS, as_user=True)
    return summary(replies, "shown on", "not shown")
