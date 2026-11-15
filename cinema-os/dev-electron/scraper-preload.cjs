const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cinemaScraper',Object.freeze({command:input=>ipcRenderer.invoke('cinema:scraper',input)}));
