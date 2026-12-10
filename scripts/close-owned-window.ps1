param(
  [Parameter(Mandatory=$true)][int]$ProcessId,
  [Parameter(Mandatory=$true)][string]$ExpectedExe,
  [Parameter(Mandatory=$true)][string]$WindowTitle
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$expected=[IO.Path]::GetFullPath($ExpectedExe)
if (!$expected.StartsWith('D:\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Expected executable must stay on D'}
$owned=Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
if (!$owned -or ![string]::Equals([IO.Path]::GetFullPath($owned.ExecutablePath),$expected,[StringComparison]::OrdinalIgnoreCase)) {throw 'Refusing WM_CLOSE: PID executable does not match this installed app'}
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class YoushengpuOwnedWindow {
  public delegate bool Callback(IntPtr hwnd, IntPtr parameter);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Callback callback, IntPtr parameter);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint process);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hwnd,StringBuilder text,int length);
  [DllImport("user32.dll",SetLastError=true)] public static extern bool PostMessageW(IntPtr hwnd,uint message,UIntPtr wparam,IntPtr lparam);
  public static IntPtr[] Find(uint process,string title) {
    var result=new List<IntPtr>();
    EnumWindows((window,unused)=>{uint owner;GetWindowThreadProcessId(window,out owner);if(owner==process){var text=new StringBuilder(2048);GetWindowTextW(window,text,text.Capacity);if(text.ToString()==title)result.Add(window);}return true;},IntPtr.Zero);
    return result.ToArray();
  }
}
'@
$windows=[YoushengpuOwnedWindow]::Find([uint32]$ProcessId,$WindowTitle)
if ($windows.Count -ne 1) {throw "Refusing WM_CLOSE: expected exactly one matching main HWND, found $($windows.Count)"}
if (![YoushengpuOwnedWindow]::PostMessageW($windows[0],0x0010,[UIntPtr]::Zero,[IntPtr]::Zero)) {throw 'WM_CLOSE could not be posted'}
@{processId=$ProcessId;executableVerified=$true;title=$WindowTitle;hwnd=('0x'+$windows[0].ToInt64().ToString('X'));normalCloseRequested=$true} | ConvertTo-Json -Compress
