<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import type { Session } from '@supabase/supabase-js';
	import { supabase } from '#lib/supabase.ts';
	import { demoModus } from '#lib/store.svelte.ts';
	import Login from '#lib/Login.svelte';

	let { children } = $props();

	let session = $state<Session | null>(null);
	let demoEingeloggt = $state(false);
	let bereit = $state(false);

	onMount(() => {
		if (demoModus) {
			try {
				demoEingeloggt = sessionStorage.getItem('demo-login') === '1';
			} catch {
				/* egal */
			}
			bereit = true;
			return;
		}
		supabase.auth.getSession().then(({ data }) => {
			session = data.session;
			bereit = true;
		});
		const { data } = supabase.auth.onAuthStateChange((_e, s) => (session = s));
		return () => data.subscription.unsubscribe();
	});

	function demoLogin() {
		demoEingeloggt = true;
		try {
			sessionStorage.setItem('demo-login', '1');
		} catch {
			/* egal */
		}
	}
</script>

{#if !bereit}
	<div class="laden" aria-busy="true"></div>
{:else if session || demoEingeloggt}
	{@render children()}
{:else}
	<Login onDemo={demoLogin} />
{/if}

<style>
	.laden {
		min-height: 100dvh;
	}
</style>
