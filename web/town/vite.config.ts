import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({base:'/town/',plugins:[react()],server:{host:'127.0.0.1',proxy:{'/api':'http://127.0.0.1:9878','/viz':'http://127.0.0.1:9878'}}});
