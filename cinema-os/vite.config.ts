import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig({
 root:fileURLToPath(new URL('.',import.meta.url)),
 base:'./',
 plugins:[react()],
 server:{host:'127.0.0.1',port:5192,strictPort:true},
 preview:{host:'127.0.0.1',port:5192,strictPort:true},
 build:{
  outDir:'dist',
  emptyOutDir:true,
  chunkSizeWarningLimit:800,
  rollupOptions:{
   output:{
    manualChunks(id){
     if(id.includes('node_modules/react-dom')||id.includes('node_modules/react/'))return 'react-vendor';
     if(id.includes('node_modules/lucide-react'))return 'icons-vendor';
    },
   },
  },
 },
});
