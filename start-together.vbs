Option Explicit

Dim shell, fileSystem, appPath
Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
appPath = fileSystem.BuildPath(fileSystem.GetParentFolderName(WScript.ScriptFullName), "Together-Portable.exe")
shell.Run Chr(34) & appPath & Chr(34), 1, False
