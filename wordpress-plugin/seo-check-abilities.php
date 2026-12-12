<?php
/**
 * Plugin Name: SEO Check MCP Abilities
 * Description: Exposes scoped SEO repair abilities (Yoast, Rank Math, AIOSEO, SEOPress, 301 Redirects, Elementor/Gutenberg inspector, audit log, hardened transport) for WordPress MCP Adapter (WP 6.9+).
 * Version: 1.6.1
 */

if (!defined('ABSPATH')) {
    exit;
}

define('SEO_CHECK_MCP_AUDIT_LOG_OPTION', 'seo_check_mcp_audit_log');

/**
 * 1. Harden MCP Adapter HTTP transport permission: require edit_posts instead of default read.
 */
add_filter('rest_pre_dispatch', function ($result, $server, $request) {
    if ($result !== null) {
        return $result;
    }
    $route = $request->get_route();
    if (is_string($route) && strpos($route, '/mcp/') === 0) {
        if (!current_user_can('edit_posts')) {
            return new WP_Error(
                'seo_check_mcp_forbidden',
                'SEO Check MCP requires at least edit_posts capability (Editor role).',
                ['status' => 403]
            );
        }
    }
    return $result;
}, 10, 3);

/**
 * Append an immutable audit log entry (capped at 200 recent mutations) for rollback & compliance.
 */
function seo_check_mcp_record_audit_log(string $action, int $object_id, array $old_values, array $new_values): void {
    $user = wp_get_current_user();
    $entries = get_option(SEO_CHECK_MCP_AUDIT_LOG_OPTION, []);
    if (!is_array($entries)) {
        $entries = [];
    }

    array_unshift($entries, [
        'timestamp'  => gmdate('c'),
        'user_id'    => $user ? (int) $user->ID : 0,
        'user_login' => $user ? (string) $user->user_login : 'cli',
        'action'     => $action,
        'object_id'  => $object_id,
        'old_values' => $old_values,
        'new_values' => $new_values,
    ]);

    if (count($entries) > 200) {
        $entries = array_slice($entries, 0, 200);
    }

    update_option(SEO_CHECK_MCP_AUDIT_LOG_OPTION, $entries, false);
}

/**
 * Helper: Purge page caches across WordPress core, LiteSpeed, WP Rocket, and W3TC.
 */
function seo_check_mcp_purge_post_cache(int $post_id): void {
    clean_post_cache($post_id);
    do_action('litespeed_purge_post', $post_id);
    if (function_exists('rocket_clean_post')) {
        rocket_clean_post($post_id);
    }
    if (function_exists('w3tc_flush_post')) {
        w3tc_flush_post($post_id);
    }
}

/**
 * Helper: Recursively inspect Elementor JSON nodes for missing image alt and heading issues.
 */
function seo_check_mcp_walk_elementor(array $nodes, string $prefix, array &$state, array &$findings): void {
    foreach ($nodes as $idx => $node) {
        if (!is_array($node)) {
            continue;
        }
        $id = !empty($node['id']) ? '#' . $node['id'] : '[' . $idx . ']';
        $loc = $prefix ? ($prefix . ' > ' . $id) : $id;
        $widget = $node['widgetType'] ?? ($node['elType'] ?? 'unknown');
        $settings = isset($node['settings']) && is_array($node['settings']) ? $node['settings'] : [];

        if ($widget === 'heading') {
            $tag = strtolower((string) ($settings['header_size'] ?? 'h2'));
            $title = trim(wp_strip_all_tags((string) ($settings['title'] ?? '')));
            if (preg_match('/^h([1-6])$/', $tag, $m)) {
                $level = (int) $m[1];
                if ($level === 1) {
                    $state['h1_count']++;
                    $findings[] = [
                        'builder'  => 'elementor',
                        'location' => $loc,
                        'widget'   => 'heading',
                        'issue'    => 'duplicate_h1',
                        'detail'   => 'Elementor heading uses <h1>: ' . mb_substr($title, 0, 80),
                    ];
                } elseif ($state['prev_heading'] > 0 && $level > $state['prev_heading'] + 1) {
                    $findings[] = [
                        'builder'  => 'elementor',
                        'location' => $loc,
                        'widget'   => 'heading',
                        'issue'    => 'skipped_heading_level',
                        'detail'   => 'Heading jumps H' . $state['prev_heading'] . ' -> H' . $level . ': ' . mb_substr($title, 0, 80),
                    ];
                }
                $state['prev_heading'] = $level;
            }
        } elseif ($widget === 'image' || $widget === 'image-box') {
            $img = isset($settings['image']) && is_array($settings['image']) ? $settings['image'] : [];
            $url = (string) ($img['url'] ?? '');
            $att_id = (int) ($img['id'] ?? 0);
            $alt = trim((string) ($img['alt'] ?? ''));
            if ($alt === '' && $att_id > 0) {
                $alt = trim((string) get_post_meta($att_id, '_wp_attachment_image_alt', true));
            }
            if ($url !== '' && $alt === '') {
                $findings[] = [
                    'builder'  => 'elementor',
                    'location' => $loc,
                    'widget'   => $widget,
                    'issue'    => 'missing_alt',
                    'detail'   => 'Missing alt text for image ' . $url . ' (attachment_id=' . $att_id . ')',
                ];
            }
        }

        if (!empty($node['elements']) && is_array($node['elements'])) {
            seo_check_mcp_walk_elementor($node['elements'], $loc, $state, $findings);
        }
    }
}

add_action('wp_abilities_api_categories_init', function () {
    if (!function_exists('wp_register_ability_category')) {
        return;
    }

    wp_register_ability_category('seo-fix', [
        'label'       => 'SEO Check Remediation',
        'description' => 'Scoped SEO repair, block inspection, redirect, and audit-log abilities for seo-web-mcp.',
    ]);
});

add_action('wp_abilities_api_init', function () {
    if (!function_exists('wp_register_ability')) {
        return;
    }

    // 1. Resolve live page or media URL to WordPress post_id or attachment_id
    wp_register_ability('seo-fix/resolve-url', [
        'label'        => 'Resolve URL to WordPress Object',
        'description'  => 'Maps a live page or media URL to its WordPress post_id or attachment_id.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['url'],
            'properties' => [
                'url' => ['type' => 'string', 'format' => 'uri'],
            ],
        ],
        'permission_callback' => fn() => current_user_can('edit_posts'),
        'execute_callback'    => function (array $input) {
            $url = esc_url_raw($input['url']);
            $post_id = url_to_postid($url);
            if ($post_id > 0) {
                return [
                    'type'   => get_post_type($post_id),
                    'id'     => $post_id,
                    'title'  => get_the_title($post_id),
                    'status' => get_post_status($post_id),
                ];
            }

            $att_id = attachment_url_to_postid($url);
            if ($att_id === 0) {
                $original_url = preg_replace('/-\d+x\d+(?=\.[^.]+$)/', '', $url);
                if ($original_url && $original_url !== $url) {
                    $att_id = attachment_url_to_postid($original_url);
                }
            }

            return $att_id > 0
                ? [
                    'type' => 'attachment',
                    'id'   => $att_id,
                    'alt'  => get_post_meta($att_id, '_wp_attachment_image_alt', true),
                ]
                : ['type' => 'not_found', 'id' => 0];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 2. Update Post SEO Metadata (Yoast SEO, Rank Math, AIOSEO, SEOPress) + Revision + Audit Log
    wp_register_ability('seo-fix/update-seo-meta', [
        'label'        => 'Update Post SEO Metadata',
        'description'  => 'Updates SEO title, meta description, and canonical URL for Yoast SEO, Rank Math, AIOSEO, or SEOPress, saves a post revision, logs old->new values, and purges cache.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['post_id'],
            'properties' => [
                'post_id'   => ['type' => 'integer'],
                'seo_title' => ['type' => 'string', 'maxLength' => 120],
                'meta_desc' => ['type' => 'string', 'maxLength' => 200],
                'canonical' => ['type' => 'string'],
            ],
        ],
        'permission_callback' => fn($input) => current_user_can('edit_post', (int) ($input['post_id'] ?? 0)),
        'execute_callback'    => function (array $input) {
            $id = (int) $input['post_id'];
            if (!get_post($id)) {
                return new WP_Error('not_found', 'Post not found.');
            }

            // Save a safety revision before modifying SEO fields
            if (function_exists('wp_save_post_revision')) {
                wp_save_post_revision($id);
            }

            $old_values = [];
            $updated = [];

            $apply_meta = function (string $key, string $val) use ($id, &$old_values, &$updated) {
                $old_values[$key] = get_post_meta($id, $key, true);
                update_post_meta($id, $key, $val);
                $updated[$key] = $val;
            };

            $has_yoast    = defined('WPSEO_VERSION');
            $has_rankmath = defined('RANK_MATH_VERSION');
            $has_aioseo   = defined('AIOSEO_VERSION') || function_exists('aioseo');
            $has_seopress = defined('SEOPRESS_VERSION');

            if (!empty($input['seo_title'])) {
                $val = sanitize_text_field($input['seo_title']);
                if ($has_yoast)    $apply_meta('_yoast_wpseo_title', $val);
                if ($has_rankmath) $apply_meta('rank_math_title', $val);
                if ($has_aioseo)   $apply_meta('_aioseo_title', $val);
                if ($has_seopress) $apply_meta('_seopress_titles_title', $val);
            }

            if (!empty($input['meta_desc'])) {
                $val = sanitize_text_field($input['meta_desc']);
                if ($has_yoast)    $apply_meta('_yoast_wpseo_metadesc', $val);
                if ($has_rankmath) $apply_meta('rank_math_description', $val);
                if ($has_aioseo)   $apply_meta('_aioseo_description', $val);
                if ($has_seopress) $apply_meta('_seopress_titles_desc', $val);
            }

            if (!empty($input['canonical'])) {
                $url = esc_url_raw($input['canonical']);
                if ($has_yoast)    $apply_meta('_yoast_wpseo_canonical', $url);
                if ($has_rankmath) $apply_meta('rank_math_canonical_url', $url);
                if ($has_aioseo)   $apply_meta('_aioseo_canonical_url', $url);
                if ($has_seopress) $apply_meta('_seopress_robots_canonical', $url);
            }

            seo_check_mcp_record_audit_log('update-seo-meta', $id, $old_values, $updated);
            seo_check_mcp_purge_post_cache($id);

            return ['post_id' => $id, 'old_values' => $old_values, 'updated' => $updated];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 3. Update Media Library alt text + Audit Log
    wp_register_ability('seo-fix/update-media-alt', [
        'label'        => 'Update Media Alt Text',
        'description'  => 'Updates _wp_attachment_image_alt for a WordPress Media attachment and records an audit log.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['attachment_id', 'alt_text'],
            'properties' => [
                'attachment_id' => ['type' => 'integer'],
                'alt_text'      => ['type' => 'string', 'maxLength' => 160],
            ],
        ],
        'permission_callback' => fn($input) => current_user_can('edit_post', (int) ($input['attachment_id'] ?? 0)),
        'execute_callback'    => function (array $input) {
            $att_id = (int) $input['attachment_id'];
            $old_alt = (string) get_post_meta($att_id, '_wp_attachment_image_alt', true);
            $alt = sanitize_text_field($input['alt_text']);
            update_post_meta($att_id, '_wp_attachment_image_alt', $alt);
            seo_check_mcp_record_audit_log(
                'update-media-alt',
                $att_id,
                ['_wp_attachment_image_alt' => $old_alt],
                ['_wp_attachment_image_alt' => $alt]
            );
            return ['attachment_id' => $att_id, 'old_alt' => $old_alt, 'alt_text' => $alt];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 4. Upsert 301 Redirect (Redirection plugin or Rank Math Redirections)
    wp_register_ability('seo-fix/upsert-redirect', [
        'label'        => 'Create 301 Redirect Rule',
        'description'  => 'Creates a 301 redirect in Redirection or Rank Math Redirections (use only after explicit user approval).',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['source_path', 'target_url'],
            'properties' => [
                'source_path' => ['type' => 'string'],
                'target_url'  => ['type' => 'string', 'format' => 'uri'],
                'status_code' => ['type' => 'integer', 'default' => 301],
            ],
        ],
        'permission_callback' => fn() => current_user_can('edit_others_posts'),
        'execute_callback'    => function (array $input) {
            $source = '/' . ltrim(sanitize_text_field($input['source_path']), '/');
            $target = esc_url_raw($input['target_url']);
            $code = in_array((int) ($input['status_code'] ?? 301), [301, 302, 307, 308], true)
                ? (int) ($input['status_code'] ?? 301)
                : 301;

            if (class_exists('Red_Item')) {
                $created = Red_Item::create([
                    'url'         => $source,
                    'action_data' => ['url' => $target],
                    'group_id'    => 1,
                    'match_type'  => 'url',
                    'action_type' => 'url',
                    'action_code' => $code,
                ]);
                if (is_wp_error($created)) {
                    return $created;
                }
                seo_check_mcp_record_audit_log('upsert-redirect', 0, [], ['provider' => 'redirection', 'source' => $source, 'target' => $target, 'code' => $code]);
                return ['provider' => 'redirection', 'source' => $source, 'target' => $target, 'code' => $code];
            }

            if (class_exists('RankMath\Redirections\DB')) {
                $id = RankMath\Redirections\DB::add([
                    'sources'     => [['pattern' => ltrim($source, '/'), 'comparison' => 'exact']],
                    'url_to'      => $target,
                    'header_code' => $code,
                    'status'      => 'active',
                ]);
                seo_check_mcp_record_audit_log('upsert-redirect', (int) $id, [], ['provider' => 'rank-math', 'source' => $source, 'target' => $target, 'code' => $code]);
                return ['provider' => 'rank-math', 'id' => $id, 'source' => $source, 'target' => $target, 'code' => $code];
            }

            return new WP_Error(
                'no_redirect_plugin',
                'Neither Redirection nor Rank Math Redirections plugin is active.'
            );
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 5. Inspect Gutenberg Blocks & Elementor JSON for missing alt / heading hierarchy issues
    wp_register_ability('seo-fix/inspect-blocks', [
        'label'        => 'Inspect Gutenberg & Elementor Blocks for SEO',
        'description'  => 'Parses Gutenberg post_content blocks and _elementor_data JSON to locate exact widgets/blocks missing alt text or violating heading hierarchy.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['post_id'],
            'properties' => [
                'post_id' => ['type' => 'integer'],
            ],
        ],
        'permission_callback' => fn($input) => current_user_can('edit_post', (int) ($input['post_id'] ?? 0)),
        'execute_callback'    => function (array $input) {
            $id = (int) $input['post_id'];
            $post = get_post($id);
            if (!$post) {
                return new WP_Error('not_found', 'Post not found.');
            }

            $findings = [];
            $state = ['h1_count' => 1, 'prev_heading' => 1];

            // Gutenberg blocks
            if (function_exists('parse_blocks') && !empty($post->post_content)) {
                $blocks = parse_blocks($post->post_content);
                foreach ($blocks as $idx => $block) {
                    $name = $block['blockName'] ?: 'classic-html';
                    $html = (string) ($block['innerHTML'] ?? '');
                    if (preg_match_all('/<img\b([^>]*)>/i', $html, $img_matches)) {
                        foreach ($img_matches[1] as $attrs) {
                            if (!preg_match('/\balt\s*=\s*["\']([^"\']+)["\']/i', $attrs)) {
                                $findings[] = [
                                    'builder'  => 'gutenberg',
                                    'location' => 'block[' . $idx . '] (' . $name . ')',
                                    'widget'   => $name,
                                    'issue'    => 'missing_alt',
                                    'detail'   => 'Image inside block missing alt text.',
                                ];
                            }
                        }
                    }
                    if (preg_match_all('/<h([1-6])\b[^>]*>(.*?)<\/h\1>/is', $html, $h_matches, PREG_SET_ORDER)) {
                        foreach ($h_matches as $hm) {
                            $lvl = (int) $hm[1];
                            $txt = trim(wp_strip_all_tags($hm[2]));
                            if ($lvl === 1) {
                                $state['h1_count']++;
                                $findings[] = [
                                    'builder'  => 'gutenberg',
                                    'location' => 'block[' . $idx . '] (' . $name . ')',
                                    'widget'   => $name,
                                    'issue'    => 'duplicate_h1',
                                    'detail'   => 'Duplicate <h1> inside content: ' . mb_substr($txt, 0, 80),
                                ];
                            } elseif ($state['prev_heading'] > 0 && $lvl > $state['prev_heading'] + 1) {
                                $findings[] = [
                                    'builder'  => 'gutenberg',
                                    'location' => 'block[' . $idx . '] (' . $name . ')',
                                    'widget'   => $name,
                                    'issue'    => 'skipped_heading_level',
                                    'detail'   => 'Heading skips H' . $state['prev_heading'] . ' -> H' . $lvl . ': ' . mb_substr($txt, 0, 80),
                                ];
                            }
                            $state['prev_heading'] = $lvl;
                        }
                    }
                }
            }

            // Elementor JSON
            $el_raw = get_post_meta($id, '_elementor_data', true);
            if (is_string($el_raw) && $el_raw !== '') {
                $el_tree = json_decode($el_raw, true);
                if (is_array($el_tree)) {
                    $el_state = ['h1_count' => 1, 'prev_heading' => 1];
                    seo_check_mcp_walk_elementor($el_tree, 'elementor', $el_state, $findings);
                }
            }

            return [
                'post_id'        => $id,
                'total_findings' => count($findings),
                'findings'       => $findings,
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 6. Read recent SEO Check MCP audit log entries (for rollback & governance)
    wp_register_ability('seo-fix/get-audit-log', [
        'label'        => 'Read SEO Check MCP Audit Log',
        'description'  => 'Returns recent SEO mutations recorded by seo-web-mcp (user, timestamp, old_values -> new_values).',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'properties' => [
                'limit' => ['type' => 'integer', 'default' => 20, 'maximum' => 100],
            ],
        ],
        'permission_callback' => fn() => current_user_can('edit_posts'),
        'execute_callback'    => function (array $input) {
            $limit = max(1, min(100, (int) ($input['limit'] ?? 20)));
            $entries = get_option(SEO_CHECK_MCP_AUDIT_LOG_OPTION, []);
            if (!is_array($entries)) {
                $entries = [];
            }
            return [
                'total'   => count($entries),
                'entries' => array_slice($entries, 0, $limit),
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);
});
