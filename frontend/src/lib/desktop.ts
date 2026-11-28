export type DesktopSettings={autoCheckUpdates:boolean;updateChannel:'stable'|'beta';notifications:boolean;startAtLogin:boolean;downloadDirectory:string;vscodePath:string;monitorRepositories:boolean;monitorDeployments:boolean;monitorInterval:number}
export type Download={id:string;name:string;url:string;path:string;state:string;received:number;total:number;speed:number;canResume:boolean;createdAt:string;error:string}
export type Update={status:string;current:string;version:string;notes:string;received:number;total:number;error:string;installable:boolean;checkedAt?:string}
export type MonitorState={running:boolean;history:{time:string;name:string;status:string;detail:string}[]}
type Desktop={
 monitorState:()=>Promise<MonitorState>;runMonitor:()=>Promise<MonitorState>;onMonitor:(fn:(v:MonitorState)=>void)=>()=>void;
 isDesktop:boolean;settings:()=>Promise<DesktopSettings>;saveSettings:(v:Partial<DesktopSettings>)=>Promise<DesktopSettings>;downloadFolder:()=>Promise<DesktopSettings>;chooseVSCode:()=>Promise<DesktopSettings>;
 downloads:()=>Promise<Download[]>;startDownload:(url:string)=>Promise<Download>;downloadAction:(id:string,action:string)=>Promise<unknown>;
 updateState:()=>Promise<Update>;checkUpdate:()=>Promise<Update>;downloadUpdate:()=>Promise<Update>;cancelUpdate:()=>Promise<Update>;installUpdate:()=>Promise<Update>;
 onDownloads:(fn:(v:Download[])=>void)=>()=>void;onUpdate:(fn:(v:Update)=>void)=>()=>void;openExternal:(url:string)=>Promise<unknown>;
 appInfo:()=>Promise<{version:string;platform:string;credentialStorage:string;updates:string}>
}
export const desktop=(window as unknown as {devpulse?:Desktop}).devpulse
export function bytes(value:number){if(!value)return '0 B';const n=Math.min(3,Math.floor(Math.log(value)/Math.log(1024)));return (value/1024**n).toFixed(n?1:0)+' '+['B','KB','MB','GB'][n]}
