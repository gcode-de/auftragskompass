<?php
/**
 * Plugin Name: AuftragsKompass Verfügbarkeits-Kalender
 * Description: Binds the public availability calendar into a WordPress page via the shortcode [ak_availability_calendar].
 * Version: 1.0.0
 * License: GPL-2.0-or-later
 */

// C033.1: cache version for the widget script (NF-18). Bump it when the
// widget changed so embedding sites load the fresh script instead of a
// cached copy. The widget stays framework-free (WK-01): the shortcode only
// outputs the custom element and loads its script as an ES module.
if (!defined('AKW_SCRIPT_VERSION')) {
    define('AKW_SCRIPT_VERSION', '1');
}

/** Every shortcode attribute is escaped before it reaches the page. */
function akw_escape($value) {
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

/**
 * [ak_availability_calendar script="..." endpoint="..." key="..."]
 * Shortcode attributes arrive per instance, so several embeds with different
 * endpoints or keys coexist on one page (Mehrfacheinbindung).
 */
function akw_availability_calendar_shortcode($atts) {
    $atts = shortcode_atts(
        [
            'script' => 'https://www.example.invalid/availability-widget/availability-widget.js',
            'endpoint' => '',
            'key' => '',
        ],
        $atts,
        'ak_availability_calendar'
    );
    // Only https script URLs load; anything else falls back to the
    // placeholder address shown in the settings panel.
    $script = $atts['script'];
    if (strpos($script, 'https://') !== 0) {
        $script = 'https://www.example.invalid/availability-widget/availability-widget.js';
    }
    // The key is a public identifier, never a secret; without one the
    // calendar cannot load availability data, so the attribute is omitted.
    $key_attribute = akw_escape($atts['key']) !== ''
        ? ' data-embed-key="' . akw_escape($atts['key']) . '"'
        : '';
    return '<ak-availability-calendar' . $key_attribute . "\n"
        . '  data-endpoint="' . akw_escape($atts['endpoint']) . "\"></ak-availability-calendar>\n"
        . '<script type="module" src="' . akw_escape($script) . '?ver=' . AKW_SCRIPT_VERSION . '"></script>';
}
add_shortcode('ak_availability_calendar', 'akw_availability_calendar_shortcode');