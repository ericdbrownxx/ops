' Starts the Ops upload agent in the background (no window). Put a shortcut to this file in shell:startup.
' Output goes to agent.log next to this file.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "cmd /c cd /d """ & dir & """ && node agent.mjs", 0, False
