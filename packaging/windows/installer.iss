#ifndef PackageDir
  #error PackageDir must identify the staged portable package
#endif
#ifndef ReleaseDir
  #error ReleaseDir is required
#endif
#ifndef AppVersion
  #error AppVersion is required
#endif

[Setup]
AppId={{9A4089EE-7C46-47C7-9B51-8205D004FBB6}
AppName=ELYN
AppVersion={#AppVersion}
AppPublisher=Ali Raed
AppPublisherURL=https://github.com/hiihiinnnn-ux/ELYN
AppSupportURL=https://github.com/hiihiinnnn-ux/ELYN/issues
AppUpdatesURL=https://github.com/hiihiinnnn-ux/ELYN/releases
DefaultDirName={localappdata}\Programs\ELYN
DefaultGroupName=ELYN
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
ChangesEnvironment=yes
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir={#ReleaseDir}
OutputBaseFilename=ELYN-v{#AppVersion}-windows-x64-setup
UninstallDisplayName=ELYN {#AppVersion}

[Tasks]
Name: "addtopath"; Description: "Add ELYN to my user PATH"; Flags: checkedonce

[Files]
Source: "{#PackageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\ELYN Quick Start"; Filename: "{app}\README.txt"

[Run]
Filename: "{app}\README.txt"; Description: "Open the ELYN quick start"; Flags: postinstall shellexec unchecked skipifsilent

[UninstallDelete]
Type: files; Name: "{app}\.elyn-path-owned"

[Code]
procedure ChangeUserPath(ActionName: String);
var
  ResultCode: Integer;
  Arguments: String;
begin
  Arguments := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\user-path.ps1') +
    '" -Action ' + ActionName + ' -InstallDirectory "' + ExpandConstant('{app}') + '"';
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Arguments,
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    RaiseException('Could not update the ELYN user PATH.');
  if ResultCode <> 0 then
    RaiseException('ELYN user PATH update failed. The existing PATH was preserved where possible.');
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('addtopath') then
    ChangeUserPath('Add');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    ChangeUserPath('Remove');
end;
