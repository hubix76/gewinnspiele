<script lang="ts">
	import { gewinnspielVorbei } from './model.ts';
	import { store } from './store.svelte.ts';

	let offen = $state(false);

	// Nur Newsletter von Gewinnspielen vorschlagen, die erledigt sind
	let vorschlaege = $derived(
		store.newsletter.filter((n) => {
			const g = store.liste.find((x) => x.id === n.gewinnspiel_id);
			return g ? gewinnspielVorbei(g) : false;
		})
	);

	function titel(id: string | null) {
		return store.liste.find((g) => g.id === id)?.titel ?? '';
	}

	function abmelden(link: string | null, mail: string | null, id: string) {
		const ziel = link ?? mail;
		if (ziel) window.open(ziel, '_blank', 'noopener');
		store.newsletterSetzen(id, 'abgemeldet');
	}
</script>

{#if vorschlaege.length}
	<section class="abmelden">
		<button class="kopf" onclick={() => (offen = !offen)} aria-expanded={offen}>
			<span>📭 {vorschlaege.length} Newsletter abbestellen?</span>
			<span class="pfeil">{offen ? '▲' : '▼'}</span>
		</button>
		{#if offen}
			<p class="hilfe">Diese Gewinnspiele sind vorbei. Die Newsletter dazu brauchst du nicht mehr.</p>
			<ul>
				{#each vorschlaege as n (n.id)}
					<li>
						<div class="info">
							<strong>{n.name || n.domain}</strong>
							<span>{titel(n.gewinnspiel_id)} · {n.anzahl} Mail{n.anzahl === 1 ? '' : 's'}</span>
						</div>
						<div class="knoepfe">
							<button class="btn klein" onclick={() => store.newsletterSetzen(n.id, 'behalten')}>Behalten</button>
							<button class="btn klein primaer" onclick={() => abmelden(n.abmelde_link, n.abmelde_mail, n.id)}>
								Abmelden ↗
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.abmelden {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: var(--radius);
		margin-bottom: 12px;
		overflow: hidden;
	}
	.kopf {
		width: 100%;
		display: flex;
		justify-content: space-between;
		align-items: center;
		border: 0;
		background: transparent;
		padding: 12px 14px;
		font-weight: 600;
		font-size: 15px;
		text-align: left;
	}
	.pfeil {
		color: var(--muted);
		font-size: 12px;
	}
	.hilfe {
		margin: 0;
		padding: 0 14px 8px;
		font-size: 13px;
		color: var(--muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0 14px 12px;
		display: grid;
		gap: 10px;
	}
	li {
		display: grid;
		gap: 8px;
		padding-top: 10px;
		border-top: 1px solid var(--line);
	}
	.info {
		display: grid;
		min-width: 0;
	}
	.info span {
		font-size: 13px;
		color: var(--muted);
	}
	.knoepfe {
		display: flex;
		gap: 8px;
	}
	.knoepfe .btn {
		flex: 1;
	}
</style>
