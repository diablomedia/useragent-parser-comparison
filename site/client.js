import { hydrate } from 'svelte';
import App from './App.svelte';

hydrate(App, {
    target: document.getElementById('dashboard'),
    props: {
        data: JSON.parse(document.getElementById('dashboard-data').textContent)
    }
});
