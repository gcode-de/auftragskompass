import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

// C033.1: the WordPress plugin is a static PHP artifact and CI has no PHP
// runtime, so the integration fixture checks its contract instead: the
// shortcode the Code area offers, escaped attributes, the widget element with
// its data attributes and the cache-versioned script load (WK-01, NF-18).
const plugin = readFileSync(
  fileURLToPath(
    new URL(
      '../../apps/wordpress-plugin/ak-availability-calendar.php',
      import.meta.url,
    ),
  ),
  'utf8',
);

test('the plugin registers the shortcode the Code area shows', () => {
  expect(plugin).toContain('Plugin Name:');
  expect(plugin).toContain("add_shortcode('ak_availability_calendar'");
  // Shortcode attributes arrive per instance, so several embeds coexist.
  expect(plugin).toContain('shortcode_atts');
});

test('every shortcode attribute is escaped before it reaches the page', () => {
  expect(plugin).toContain('htmlspecialchars');
  expect(plugin).toContain("akw_escape($atts['key'])");
  expect(plugin).toContain("akw_escape($atts['endpoint'])");
  expect(plugin).toContain('akw_escape($script)');
  // No attribute may be echoed raw.
  expect(plugin).not.toMatch(/echo\s+\$atts/);
});

test('the shortcode outputs the widget element and a versioned script', () => {
  expect(plugin).toContain('<ak-availability-calendar');
  expect(plugin).toContain('data-endpoint');
  expect(plugin).toContain('data-embed-key');
  expect(plugin).toContain('<script type="module"');
  // NF-18: the script load carries a cache version the operator can bump.
  expect(plugin).toContain('AKW_SCRIPT_VERSION');
  expect(plugin).toContain('ver=');
  // Only https script URLs load.
  expect(plugin).toContain("'https://'");
});
