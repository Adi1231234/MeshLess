# PSScriptAnalyzer settings for every .ps1 in the repo (check.yml). The scripts run on Windows
# PowerShell 5.1, so syntax is checked against it. A script that does not parse is reported with
# severity ParseError, which a list of severities must name, or it passes. Rules left out, and why:
# - PSAvoidUsingWriteHost: install.ps1 and its kin talk to the person who runs them.
# - PSUseShouldProcessForStateChangingFunctions: the functions are internal helpers dot-sourced by
#   one script, not cmdlets anyone calls with -WhatIf.
@{
    Severity     = @('ParseError', 'Error', 'Warning')
    ExcludeRules = @(
        'PSAvoidUsingWriteHost',
        'PSUseShouldProcessForStateChangingFunctions'
    )
    Rules        = @{
        PSUseCompatibleSyntax = @{ Enable = $true; TargetVersions = @('5.1') }
    }
}
