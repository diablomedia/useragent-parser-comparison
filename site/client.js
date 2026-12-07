import App from './App.svelte';

new App({
    target: document.getElementById('dashboard'),
    hydrate: true,
    props: {
        data: JSON.parse(document.getElementById('dashboard-data').textContent)
    }
});
