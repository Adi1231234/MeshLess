# Parts of the install scripts that need no service: these change nothing on the machine.

BeforeAll {
    $install = Split-Path $PSScriptRoot
    . "$install\watch.ps1"
}

Describe 'Test-PipeReachedHub' {
    BeforeEach {
        $script:MeshLessData = "$TestDrive\$([guid]::NewGuid())"
        $script:PipeLog = "$MeshLessData\pipe.log"
        New-Item -ItemType Directory $MeshLessData | Out-Null
        $script:earlier = "2026/01/02 03:04:05 hub: connected as pc-1 (session 1)`n" * 3
        $script:connected = "2026/01/02 03:05:05 hub: connected as pc-1 (session 2)`n"
        $script:other = "2026/01/02 03:05:06 serve: something else`n"
    }

    It 'finds the hub only in what was logged since' {
        [IO.File]::WriteAllText($PipeLog, $earlier + $other)
        Test-PipeReachedHub $earlier.Length | Should -BeFalse
        [IO.File]::AppendAllText($PipeLog, $connected)
        Test-PipeReachedHub $earlier.Length | Should -BeTrue
    }

    It 'takes a PC that asks to join for one that reached the hub' {
        [IO.File]::WriteAllText($PipeLog, "2026/01/02 03:05:05 hub: asked to join as request ab12`n")
        Test-PipeReachedHub 0 | Should -BeTrue
    }

    It 'looks at the end of the full log too when the program began a new one' {
        [IO.File]::WriteAllText("$MeshLessData\pipe-2026-01-01T00-00-00.000.log", $earlier + $connected)
        [IO.File]::WriteAllText("$MeshLessData\pipe-2026-01-02T03-05-06.000.log", $earlier + $other)
        [IO.File]::WriteAllText($PipeLog, $other)
        Test-PipeReachedHub $earlier.Length | Should -BeFalse
        [IO.File]::AppendAllText("$MeshLessData\pipe-2026-01-02T03-05-06.000.log", $connected)
        Test-PipeReachedHub $earlier.Length | Should -BeTrue
    }

    It 'has no answer but no without a log' {
        Test-PipeReachedHub 0 | Should -BeFalse
        Test-PipeReachedHub 100 | Should -BeFalse
    }

    It 'reads a log the program has open, up to its last line' {
        $writer = [IO.File]::Open($PipeLog, 'Create', 'Write', 'ReadWrite, Delete')
        try {
            $line = [Text.Encoding]::ASCII.GetBytes($earlier + $connected)
            $writer.Write($line, 0, $line.Length)
            $writer.Flush()
            Test-PipeReachedHub $earlier.Length | Should -BeTrue
        } finally { $writer.Dispose() }
    }
}

Describe 'Open-AdminEvent' {
    It 'lets only SYSTEM and administrators use the event' {
        $command = ". '$install\lib.ps1'; (Open-AdminEvent 'MeshLess test $([guid]::NewGuid())').GetAccessControl().GetSecurityDescriptorSddlForm('Access')"
        powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $command | Should -Match '^D:(\(A;;[^;]+;;;(SY|BA)\)){2}$'
    }
}
