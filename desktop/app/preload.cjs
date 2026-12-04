const { contextBridge, ipcRenderer } = require('electron');
// Keep the learning identity if another program occupies the saved local port.
const argument = name => process.argv.find(value => value.startsWith(name + '='))?.slice(name.length + 1);
const localOrigin = argument('--edupilot-origin');
if (localOrigin && location.origin === localOrigin && !localStorage.getItem('eduowl_uid')) {
  localStorage.setItem('eduowl_uid', argument('--edupilot-uid'));
}
// Only the local recovery / connection setup screen receives privileged desktop controls.
if (location.protocol === 'file:') contextBridge.exposeInMainWorld('edupilotDesktop', {
  state: () => ipcRenderer.invoke('desktop:state'),
  retry: () => ipcRenderer.invoke('desktop:retry'),
  logs: () => ipcRenderer.invoke('desktop:logs'),
  connectCloud: (url) => ipcRenderer.invoke('desktop:connect-cloud', url),
  useLocal: () => ipcRenderer.invoke('desktop:use-local'),
  onState: callback => ipcRenderer.on('desktop:state', (_event, state) => callback(state)),
});
