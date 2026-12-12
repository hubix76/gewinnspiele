import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			// Reine Single-Page-App: Daten kommen direkt aus Supabase (mit RLS)
			adapter: adapter({ fallback: 'index.html' })
		})
	]
});
