import {contextBridge,ipcRenderer} from 'electron';

contextBridge.exposeInMainWorld('cinemaReadOnly',{
 read:(id:string,path:string):Promise<unknown>=>ipcRenderer.invoke('cinema:read',{id,path}),
 cancel:(id:string):Promise<void>=>ipcRenderer.invoke('cinema:cancel',id),
});
