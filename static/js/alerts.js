// Consolidated alert logic for banner and dashboard
(function(window, document){
    'use strict';

    function getDismissKey(alert) {
        // Prefer stable id fields, fallback to severity-based key if id missing
        const id = alert && (alert.id || alert.pk || alert.alert_id || null);
        if (id) return `dismissedAlert:${String(id)}`;
        // Use severity fallback with date part to allow new alerts of same severity to reappear daily
        const sev = alert && (alert.severity_level || alert.severity || 0);
        const dateKey = new Date().toISOString().slice(0,10); // YYYY-MM-DD
        return `dismissedAlert:sev:${sev}:${dateKey}`;
    }

    function animateHide(element) {
        if (!element) return;
        element.style.transition = 'opacity 250ms ease, transform 250ms ease';
        element.style.opacity = '1';
        element.style.transform = 'translateY(0)';
        requestAnimationFrame(() => {
            element.style.opacity = '0';
            element.style.transform = 'translateY(-6px)';
        });
        setTimeout(() => {
            element.classList.add('d-none');
            // clear inline styles added for animation
            element.style.transition = '';
            element.style.opacity = '';
            element.style.transform = '';
        }, 260);
    }

    function initAlerts(options) {
        options = options || {};
        const banner = document.getElementById('alerts-banner');
        if (!banner) return;

        // Small helper to attach close with persistence
        function attachClose(alertObj) {
            const closeBtn = document.getElementById('alerts-banner-close');
            if (!closeBtn) return;
            const key = getDismissKey(alertObj);
            const newBtn = closeBtn.cloneNode(true);
            closeBtn.parentNode.replaceChild(newBtn, closeBtn);
            newBtn.addEventListener('click', function() {
                try {
                    localStorage.setItem(key, 'true');
                } catch (e) {
                    // ignore storage errors (privacy mode)
                }
                animateHide(banner);
            });
        }

        // fetch alerts and update banner
        function fetchAndUpdate() {
            fetch('/api/flood-alerts/?active=true')
                .then(res => {
                    if (!res.ok) throw new Error('Network response not ok');
                    return res.json();
                })
                .then(data => {
                    if (!data || !data.results || data.results.length === 0) {
                        // hide
                        banner.classList.add('d-none');
                        return;
                    }

                    const alerts = data.results.sort((a,b) => (b.severity_level || b.severity || 0) - (a.severity_level || a.severity || 0));
                    const top = alerts[0];

                    const titleEl = document.getElementById('alert-title-banner');
                    const msgEl = document.getElementById('alert-message');
                    const countdownEl = document.getElementById('alert-countdown');
                    const timeEl = document.getElementById('alert-time');

                    if (titleEl) titleEl.textContent = (top.title && top.title.toUpperCase()) || 'ACTIVE FLOOD ALERT';
                    if (msgEl) msgEl.textContent = top.title || top.description || 'Emergency flood warning in effect';

                    // countdown
                    if (countdownEl) {
                        if (top.predicted_flood_time) {
                            const pt = new Date(top.predicted_flood_time);
                            const now = new Date();
                            const ms = pt - now;
                            if (ms > 0) {
                                const h = Math.floor(ms / (1000*60*60));
                                const m = Math.floor((ms % (1000*60*60)) / (1000*60));
                                countdownEl.textContent = `ETA: ${h}h ${m}m`;
                            } else {
                                countdownEl.textContent = 'Impact Imminent';
                            }
                        } else {
                            countdownEl.textContent = '';
                        }
                    }

                    if (timeEl && top.updated_at) {
                        const t = new Date(top.updated_at);
                        timeEl.textContent = t.toLocaleString();
                    }

                    // Check dismissal storage
                    const dismissalKey = getDismissKey(top);
                    const dismissed = (function(){
                        try { return localStorage.getItem(dismissalKey) === 'true'; } catch(e) { return false; }
                    })();

                    if (dismissed) {
                        // Respect dismissal
                        banner.classList.add('d-none');
                    } else {
                        // show banner with slight entrance animation
                        banner.classList.remove('d-none');
                        banner.style.opacity = '0';
                        banner.style.transform = 'translateY(-6px)';
                        requestAnimationFrame(() => {
                            banner.style.transition = 'opacity 200ms ease, transform 200ms ease';
                            banner.style.opacity = '1';
                            banner.style.transform = 'translateY(0)';
                        });
                        setTimeout(() => {
                            banner.style.transition = '';
                            banner.style.opacity = '';
                            banner.style.transform = '';
                        }, 220);

                        attachClose(top);

                        // Play sound for high severity
                        if ((top.severity_level || top.severity || 0) >= 3) {
                            if (typeof window.initAudioContext === 'function') {
                                window.initAudioContext();
                            }
                            if (typeof window.playAlertSound === 'function') {
                                window.playAlertSound();
                            }
                        }
                    }
                })
                .catch(err => {
                    console.error('Error fetching alerts', err && err.message);
                    banner.classList.add('d-none');
                });
        }

        // initial fetch
        fetchAndUpdate();
        // periodic
        const interval = options.intervalMs || 30000;
        const timer = setInterval(fetchAndUpdate, interval);

        // expose a way to stop polling
        return { stop: () => clearInterval(timer) };
    }

    // expose on window
    window.AlertModule = {
        init: initAlerts,
        getDismissKey: getDismissKey,
        animateHide: animateHide
    };

})(window, document);
