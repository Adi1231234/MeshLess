# PSScriptAnalyzer settings for every .ps1 in the repo (check.yml). The scripts run on Windows
# PowerShell 5.1, so syntax is checked against it. Rules left out, and why:
# - PSAvoidUsingWriteHost: install.ps1 and its kin talk to the person who runs them.
# - PSUseShouldProcessForStateChangingFunctions: the functions are internal helpers dot-sourced by
#   one script, not cmdlets anyone calls with -WhatIf.
# - PSUseSingularNouns: it flags Enable-ServiceSas, where SAS is an acronym (Secure Attention Sequence).
@{
    Severity     = @('Error', 'Warning')
    ExcludeRules = @(
        'PSAvoidUsingWriteHost',
        'PSUseShouldProcessForStateChangingFunctions',
        'PSUseSingularNouns'
    )
    Rules        = @{
        PSUseCompatibleSyntax = @{ Enable = $true; TargetVersions = @('5.1') }
    }
}
