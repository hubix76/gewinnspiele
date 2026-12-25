<script lang="ts">
	import type { MailTreffer } from './model.ts';
	import { formatDatum } from './model.ts';
	import { textTeile } from './mail-text.ts';

	let { mail, onZu }: { mail: MailTreffer; onZu: () => void } = $props();

	let dialog: HTMLDialogElement;
	let teile = $derived(textTeile(mail.text ?? ''));
	$effect(() => {
		dialog.showModal();
	});
</script>

<dialog bind:this={dialog} onclose={onZu} aria-label="Mail anzeigen">
	<div class="kopf">
		<h2>{mail.betreff}</h2>
		<button class="btn klein" onclick={() => dialog.close()}>Schließen</button>
	</div>
	<p class="meta">
		von {mail.absender}{#if mail.empfangen_am}{' · '}{formatDatum(mail.empfangen_am.slice(0, 10))}{/if}
		{#if mail.empfaenger}<br />an {mail.empfaenger}{/if}
	</p>
	{#if mail.verdacht}<p class="warnung">⚠️ {mail.verdacht}. Links sind hier deshalb nicht anklickbar.</p>{/if}
	<div class="text">{#each teile as t}{#if t.url && !mail.verdacht}<a href={t.url} target="_blank" rel="noopener noreferrer">{t.host} ↗</a>{:else if t.url}[Link: {t.host}]{:else}{t.text}{/if}{/each}</div>
</dialog>

<style>
	dialog {
		width: min(640px, calc(100vw - 24px));
		max-height: calc(100dvh - 48px);
		margin: auto;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		color: inherit;
		overflow-y: auto;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.5);
	}
	.kopf {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 10px;
	}
	.kopf .btn {
		flex: none;
	}
	h2 {
		margin: 0;
		font-size: 17px;
		overflow-wrap: anywhere;
	}
	.meta,
	.warnung {
		margin: 8px 0 0;
		font-size: 13px;
		overflow-wrap: anywhere;
	}
	.meta {
		color: var(--muted);
	}
	.warnung {
		color: var(--danger);
	}
	.text {
		margin-top: 14px;
		font-size: 15px;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.text a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
