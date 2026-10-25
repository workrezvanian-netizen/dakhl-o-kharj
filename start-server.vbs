Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\m.rezvanian\Downloads\dakhl-o-kharj-updated_65"
WshShell.Run "npx http-server dakhl-o-kharj -p 8080 -c-1", 0, False
