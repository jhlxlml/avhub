// Windows/Electron can add one DIP to setContentSize at the observed 200% DPI.
// Correct from measured native bounds, then let each harness assert the exact
// renderer viewport. Never treat a requested size as an observed test size.
export async function resizeDesktop(app,width,height){
 return app.evaluate(({BrowserWindow,screen},{width,height})=>{
  const window=BrowserWindow.getAllWindows()[0];window.setContentSize(width,height);
  const first=window.getContentBounds();
  if(first.width!==width||first.height!==height)window.setContentSize(width+width-first.width,height+height-first.height);
  const actual=window.getContentBounds();
  return {requested:{width,height},first:{width:first.width,height:first.height},actual:{width:actual.width,height:actual.height},scale:screen.getDisplayMatching(window.getBounds()).scaleFactor,zoom:window.webContents.getZoomFactor()};
 },{width,height});
}
