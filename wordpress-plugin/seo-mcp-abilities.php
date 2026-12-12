<?php
/**
 * Plugin Name: SEO Web MCP Abilities
 * Description: Exposes scoped SEO repair, content publishing, and media abilities (Yoast, Rank Math, AIOSEO, SEOPress, 301 Redirects, Elementor/Gutenberg inspector, Media upload, Draft creation & approved Publish, audit log, hardened transport) for WordPress MCP Adapter (WP 6.9+).
 * Version: 1.7.0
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
                'post_id'       => ['type' => 'integer'],
                'seo_title'     => ['type' => 'string', 'maxLength' => 120],
                'meta_desc'     => ['type' => 'string', 'maxLength' => 200],
                'focus_keyword' => ['type' => 'string', 'maxLength' => 120],
                'canonical'     => ['type' => 'string'],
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

            if (!empty($input['focus_keyword'])) {
                $val = sanitize_text_field($input['focus_keyword']);
                if ($has_yoast)    $apply_meta('_yoast_wpseo_focuskw', $val);
                if ($has_rankmath) $apply_meta('rank_math_focus_keyword', $val);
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

    // 7. Upload an image (base64 or remote URL) to WordPress Media Library with alt text
    wp_register_ability('seo-fix/upload-media', [
        'label'        => 'Upload Media Image with Alt Text',
        'description'  => 'Uploads a base64-encoded image or remote image URL into the WordPress Media Library, sets _wp_attachment_image_alt, and records an audit log.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['filename'],
            'properties' => [
                'filename'    => ['type' => 'string', 'description' => 'Target filename (e.g., coir-mat-thumb.jpg)'],
                'base64_data' => ['type' => 'string', 'description' => 'Base64-encoded image bytes (without or with data URI prefix)'],
                'image_url'   => ['type' => 'string', 'description' => 'Alternative remote image URL to sideload'],
                'alt_text'    => ['type' => 'string', 'description' => 'Descriptive SEO alt text'],
                'title'       => ['type' => 'string', 'description' => 'Attachment title'],
            ],
        ],
        'permission_callback' => fn() => current_user_can('upload_files'),
        'execute_callback'    => function (array $input) {
            if (!function_exists('wp_generate_attachment_metadata')) {
                require_once ABSPATH . 'wp-admin/includes/image.php';
                require_once ABSPATH . 'wp-admin/includes/file.php';
                require_once ABSPATH . 'wp-admin/includes/media.php';
            }

            $filename = sanitize_file_name((string) ($input['filename'] ?? 'image.jpg'));
            if ($filename === '') {
                $filename = 'image-' . time() . '.jpg';
            }

            $attachment_id = 0;

            if (!empty($input['base64_data'])) {
                $raw = (string) $input['base64_data'];
                if (preg_match('/^data:image\/[a-zA-Z0-9.+-]+;base64,/', $raw)) {
                    $raw = preg_replace('/^data:image\/[a-zA-Z0-9.+-]+;base64,/', '', $raw);
                }
                $bytes = base64_decode($raw, true);
                if ($bytes === false || $bytes === '') {
                    return new WP_Error('invalid_base64', 'Invalid base64_data payload.', ['status' => 400]);
                }

                $upload = wp_upload_bits($filename, null, $bytes);
                if (!empty($upload['error'])) {
                    return new WP_Error('upload_failed', (string) $upload['error'], ['status' => 500]);
                }

                $filetype = wp_check_filetype($upload['file']);
                $attachment_id = wp_insert_attachment([
                    'post_mime_type' => $filetype['type'] ?: 'image/jpeg',
                    'post_title'     => sanitize_text_field((string) ($input['title'] ?? pathinfo($filename, PATHINFO_FILENAME))),
                    'post_content'   => '',
                    'post_status'    => 'inherit',
                ], $upload['file']);

                if (is_wp_error($attachment_id)) {
                    return $attachment_id;
                }

                $meta = wp_generate_attachment_metadata($attachment_id, $upload['file']);
                if (is_array($meta)) {
                    wp_update_attachment_metadata($attachment_id, $meta);
                }
            } elseif (!empty($input['image_url'])) {
                $sideload = media_sideload_image(esc_url_raw((string) $input['image_url']), 0, sanitize_text_field((string) ($input['title'] ?? '')), 'id');
                if (is_wp_error($sideload)) {
                    return $sideload;
                }
                $attachment_id = (int) $sideload;
            } else {
                return new WP_Error('missing_media_source', 'Provide either base64_data or image_url.', ['status' => 400]);
            }

            $alt = sanitize_text_field((string) ($input['alt_text'] ?? ''));
            if ($alt !== '') {
                update_post_meta($attachment_id, '_wp_attachment_image_alt', $alt);
            }

            $source_url = wp_get_attachment_url($attachment_id);
            seo_check_mcp_record_audit_log('upload-media', $attachment_id, [], [
                'filename'   => $filename,
                'alt_text'   => $alt,
                'source_url' => $source_url,
            ]);

            return [
                'attachment_id' => $attachment_id,
                'source_url'    => $source_url,
                'alt_text'      => $alt,
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 8. Create a Draft post/page with SEO metadata, featured thumbnail & Polylang language support
    wp_register_ability('seo-fix/create-draft', [
        'label'        => 'Create SEO Draft Post',
        'description'  => 'Creates a new WordPress post/page strictly in draft status with SEO metadata (Rank Math/Yoast/AIOSEO/SEOPress), featured thumbnail, and optional Polylang language linking.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['title', 'content'],
            'properties' => [
                'title'                  => ['type' => 'string'],
                'content'                => ['type' => 'string', 'description' => 'HTML or Gutenberg block content'],
                'post_type'              => ['type' => 'string', 'enum' => ['post', 'page'], 'default' => 'post'],
                'slug'                   => ['type' => 'string'],
                'excerpt'                => ['type' => 'string'],
                'lang'                   => ['type' => 'string', 'description' => 'Optional Polylang/WPML language code (e.g., en, ko, vi)'],
                'translation_of_post_id' => ['type' => 'integer', 'description' => 'Optional source post ID to link Polylang/WPML translations'],
                'featured_media_id'      => ['type' => 'integer', 'description' => 'Optional Media attachment ID for featured thumbnail'],
                'category_ids'           => ['type' => 'array', 'items' => ['type' => 'integer'], 'description' => 'Optional WordPress category IDs to assign'],
                'categories'             => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Optional category names/slugs (resolved or created automatically)'],
                'seo_title'              => ['type' => 'string'],
                'meta_desc'              => ['type' => 'string'],
                'focus_keyword'          => ['type' => 'string'],
                'canonical'              => ['type' => 'string'],
            ],
        ],
        'permission_callback' => fn() => current_user_can('edit_posts'),
        'execute_callback'    => function (array $input) {
            $post_type = ($input['post_type'] ?? 'post') === 'page' ? 'page' : 'post';
            $post_args = [
                'post_title'   => sanitize_text_field((string) $input['title']),
                'post_content' => wp_kses_post((string) $input['content']),
                'post_status'  => 'draft',
                'post_type'    => $post_type,
            ];
            if (!empty($input['slug'])) {
                $post_args['post_name'] = sanitize_title((string) $input['slug']);
            }
            if (!empty($input['excerpt'])) {
                $post_args['post_excerpt'] = sanitize_textarea_field((string) $input['excerpt']);
            }

            $post_id = wp_insert_post($post_args, true);
            if (is_wp_error($post_id)) {
                return $post_id;
            }

            if (!empty($input['featured_media_id'])) {
                set_post_thumbnail($post_id, (int) $input['featured_media_id']);
            }

            // Assign WordPress categories (by IDs or names/slugs) for post_type === 'post'
            if ($post_type === 'post') {
                $prev_cat_lang = null;
                if (!empty($input['lang']) && has_action('wpml_switch_language')) {
                    $prev_cat_lang = apply_filters('wpml_current_language', null);
                    do_action('wpml_switch_language', sanitize_key((string) $input['lang']));
                }

                $cat_ids = [];
                if (!empty($input['category_ids']) && is_array($input['category_ids'])) {
                    foreach ($input['category_ids'] as $cid) {
                        if ((int) $cid > 0) {
                            $cat_ids[] = (int) $cid;
                        }
                    }
                }
                if (!empty($input['categories']) && is_array($input['categories'])) {
                    foreach ($input['categories'] as $cat_name) {
                        $name = sanitize_text_field((string) $cat_name);
                        if ($name === '') continue;
                        $term = get_term_by('slug', sanitize_title($name), 'category')
                            ?: get_term_by('name', $name, 'category');
                        if ($term && !is_wp_error($term)) {
                            $cat_ids[] = (int) $term->term_id;
                        } else {
                            $inserted = wp_insert_term($name, 'category');
                            if (!is_wp_error($inserted) && !empty($inserted['term_id'])) {
                                $cat_ids[] = (int) $inserted['term_id'];
                            }
                        }
                    }
                }
                if (!empty($cat_ids)) {
                    // Auto-translate category IDs to the post's target language (WPML / Polylang)
                    if (!empty($input['lang'])) {
                        $target_lang = sanitize_key((string) $input['lang']);
                        $translated_ids = [];
                        foreach ($cat_ids as $cid) {
                            if (function_exists('pll_get_term')) {
                                $t_id = pll_get_term($cid, $target_lang);
                                $translated_ids[] = $t_id ? (int) $t_id : $cid;
                            } elseif (has_filter('wpml_object_id')) {
                                $t_id = apply_filters('wpml_object_id', $cid, 'category', true, $target_lang);
                                $translated_ids[] = $t_id ? (int) $t_id : $cid;
                            } else {
                                $translated_ids[] = $cid;
                            }
                        }
                        $cat_ids = $translated_ids;
                    }
                    wp_set_post_categories($post_id, array_values(array_unique($cat_ids)), false);
                }

                if ($prev_cat_lang && has_action('wpml_switch_language')) {
                    do_action('wpml_switch_language', $prev_cat_lang);
                }
            }

            // Polylang OR WPML language & translation linking
            if (!empty($input['lang'])) {
                $lang = sanitize_key((string) $input['lang']);
                $source_id = !empty($input['translation_of_post_id']) ? (int) $input['translation_of_post_id'] : 0;

                if (function_exists('pll_set_post_language')) {
                    pll_set_post_language($post_id, $lang);
                    if ($source_id > 0 && function_exists('pll_get_post_translations') && function_exists('pll_save_post_translations')) {
                        $translations = pll_get_post_translations($source_id);
                        if (!is_array($translations)) {
                            $translations = [];
                        }
                        $translations[$lang] = $post_id;
                        pll_save_post_translations($translations);
                    }
                } elseif (has_action('wpml_set_element_language_details')) {
                    $element_type = 'post_' . $post_type;
                    $trid = null;
                    $source_lang = null;
                    if ($source_id > 0) {
                        $trid = apply_filters('wpml_element_trid', null, $source_id, $element_type);
                        $lang_details = apply_filters('wpml_post_language_details', null, $source_id);
                        if (is_array($lang_details) && !empty($lang_details['language_code'])) {
                            $source_lang = $lang_details['language_code'];
                        }
                    }
                    if (!$trid) {
                        $trid = apply_filters('wpml_element_trid', null, $post_id, $element_type);
                    }
                    do_action('wpml_set_element_language_details', [
                        'element_id'           => $post_id,
                        'element_type'         => $element_type,
                        'trid'                 => $trid,
                        'language_code'        => $lang,
                        'source_language_code' => $source_lang ?: null,
                    ]);
                }
            }

            // Apply SEO plugin metadata
            $has_yoast    = defined('WPSEO_VERSION');
            $has_rankmath = defined('RANK_MATH_VERSION');
            $has_aioseo   = defined('AIOSEO_VERSION') || function_exists('aioseo');
            $has_seopress = defined('SEOPRESS_VERSION');

            if (!empty($input['seo_title'])) {
                $val = sanitize_text_field((string) $input['seo_title']);
                if ($has_yoast)    update_post_meta($post_id, '_yoast_wpseo_title', $val);
                if ($has_rankmath) update_post_meta($post_id, 'rank_math_title', $val);
                if ($has_aioseo)   update_post_meta($post_id, '_aioseo_title', $val);
                if ($has_seopress) update_post_meta($post_id, '_seopress_titles_title', $val);
            }
            if (!empty($input['meta_desc'])) {
                $val = sanitize_text_field((string) $input['meta_desc']);
                if ($has_yoast)    update_post_meta($post_id, '_yoast_wpseo_metadesc', $val);
                if ($has_rankmath) update_post_meta($post_id, 'rank_math_description', $val);
                if ($has_aioseo)   update_post_meta($post_id, '_aioseo_description', $val);
                if ($has_seopress) update_post_meta($post_id, '_seopress_titles_desc', $val);
            }
            if (!empty($input['focus_keyword'])) {
                $val = sanitize_text_field((string) $input['focus_keyword']);
                if ($has_yoast)    update_post_meta($post_id, '_yoast_wpseo_focuskw', $val);
                if ($has_rankmath) update_post_meta($post_id, 'rank_math_focus_keyword', $val);
            }
            if (!empty($input['canonical'])) {
                $url = esc_url_raw((string) $input['canonical']);
                if ($has_yoast)    update_post_meta($post_id, '_yoast_wpseo_canonical', $url);
                if ($has_rankmath) update_post_meta($post_id, 'rank_math_canonical_url', $url);
                if ($has_aioseo)   update_post_meta($post_id, '_aioseo_canonical_url', $url);
                if ($has_seopress) update_post_meta($post_id, '_seopress_robots_canonical', $url);
            }

            seo_check_mcp_record_audit_log('create-draft', $post_id, [], [
                'title'     => $post_args['post_title'],
                'post_type' => $post_type,
                'status'    => 'draft',
                'lang'      => $input['lang'] ?? null,
            ]);

            return [
                'post_id'     => $post_id,
                'status'      => 'draft',
                'post_type'   => $post_type,
                'lang'        => $input['lang'] ?? null,
                'edit_url'    => get_edit_post_link($post_id, 'raw'),
                'preview_url' => get_preview_post_link($post_id),
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 9. Publish approved draft post(s) after explicit user confirmation
    wp_register_ability('seo-fix/publish-draft', [
        'label'        => 'Publish Approved SEO Draft',
        'description'  => 'Transitions approved draft/pending WordPress post(s) to published status, purges page cache, and records an audit log. Requires confirm_publish=true.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'required'   => ['confirm_publish'],
            'properties' => [
                'post_id'         => ['type' => 'integer', 'description' => 'Single draft post ID to publish'],
                'post_ids'        => ['type' => 'array', 'items' => ['type' => 'integer'], 'description' => 'Optional list of draft post IDs (e.g., multilingual translations) to publish'],
                'confirm_publish' => ['type' => 'boolean', 'description' => 'Must be true after explicit user approval'],
            ],
        ],
        'permission_callback' => fn() => current_user_can('publish_posts'),
        'execute_callback'    => function (array $input) {
            if (empty($input['confirm_publish'])) {
                return new WP_Error(
                    'publish_not_confirmed',
                    'confirm_publish=true is required after explicit user approval.',
                    ['status' => 400]
                );
            }

            $ids = [];
            if (!empty($input['post_id'])) {
                $ids[] = (int) $input['post_id'];
            }
            if (!empty($input['post_ids']) && is_array($input['post_ids'])) {
                foreach ($input['post_ids'] as $pid) {
                    $ids[] = (int) $pid;
                }
            }
            $ids = array_values(array_unique(array_filter($ids, fn($id) => $id > 0)));
            if (empty($ids)) {
                return new WP_Error('missing_post_id', 'Provide post_id or post_ids.', ['status' => 400]);
            }

            $published = [];
            foreach ($ids as $pid) {
                $post = get_post($pid);
                if (!$post) {
                    $published[] = ['post_id' => $pid, 'error' => 'Post not found'];
                    continue;
                }
                $old_status = (string) $post->post_status;
                if ($old_status === 'publish') {
                    $published[] = [
                        'post_id' => $pid,
                        'status'  => 'publish',
                        'url'     => get_permalink($pid),
                        'note'    => 'Already published',
                    ];
                    continue;
                }

                // Snapshot WPML / Polylang language before wp_update_post so status change never resets language
                $wpml_lang_info = has_filter('wpml_post_language_details')
                    ? apply_filters('wpml_post_language_details', null, $pid)
                    : null;
                $wpml_trid = has_filter('wpml_element_trid')
                    ? apply_filters('wpml_element_trid', null, $pid, 'post_' . $post->post_type)
                    : null;
                $pll_lang = function_exists('pll_get_post_language') ? pll_get_post_language($pid) : null;

                $res = wp_update_post([
                    'ID'          => $pid,
                    'post_status' => 'publish',
                ], true);
                if (is_wp_error($res)) {
                    $published[] = ['post_id' => $pid, 'error' => $res->get_error_message()];
                    continue;
                }

                if ($pll_lang && function_exists('pll_set_post_language')) {
                    pll_set_post_language($pid, $pll_lang);
                } elseif (is_array($wpml_lang_info) && !empty($wpml_lang_info['language_code']) && has_action('wpml_set_element_language_details')) {
                    do_action('wpml_set_element_language_details', [
                        'element_id'           => $pid,
                        'element_type'         => 'post_' . $post->post_type,
                        'trid'                 => $wpml_trid,
                        'language_code'        => $wpml_lang_info['language_code'],
                        'source_language_code' => $wpml_lang_info['source_language_code'] ?? null,
                    ]);
                }

                seo_check_mcp_record_audit_log('publish-draft', $pid, ['post_status' => $old_status], ['post_status' => 'publish']);
                seo_check_mcp_purge_post_cache($pid);

                $published[] = [
                    'post_id' => $pid,
                    'status'  => 'publish',
                    'url'     => get_permalink($pid),
                ];
            }

            return [
                'total'     => count($published),
                'published' => $published,
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);

    // 10. List WordPress categories (with optional Polylang/WPML language filter)
    wp_register_ability('seo-fix/list-categories', [
        'label'        => 'List WordPress Categories',
        'description'  => 'Returns available WordPress post categories (term_id, name, slug, count) for assigning categories during draft creation.',
        'category'     => 'seo-fix',
        'input_schema' => [
            'type'       => 'object',
            'properties' => [
                'lang' => ['type' => 'string', 'description' => 'Optional language code (e.g., en, ko, vi) for Polylang/WPML'],
            ],
        ],
        'permission_callback' => fn() => current_user_can('edit_posts'),
        'execute_callback'    => function (array $input) {
            $args = [
                'taxonomy'   => 'category',
                'hide_empty' => false,
                'number'     => 100,
            ];
            $prev_wpml_lang = null;
            if (!empty($input['lang'])) {
                $req_lang = sanitize_key((string) $input['lang']);
                if (function_exists('pll_get_term_language')) {
                    $args['lang'] = $req_lang;
                } elseif (has_action('wpml_switch_language')) {
                    $prev_wpml_lang = apply_filters('wpml_current_language', null);
                    do_action('wpml_switch_language', $req_lang);
                }
            }
            $terms = get_terms($args);
            if ($prev_wpml_lang && has_action('wpml_switch_language')) {
                do_action('wpml_switch_language', $prev_wpml_lang);
            }
            if (is_wp_error($terms)) {
                return $terms;
            }
            $categories = [];
            foreach ($terms as $t) {
                $term_lang = null;
                if (function_exists('pll_get_term_language')) {
                    $term_lang = pll_get_term_language($t->term_id) ?: null;
                } elseif (has_filter('wpml_element_language_code')) {
                    $term_lang = apply_filters('wpml_element_language_code', null, [
                        'element_id'   => $t->term_id,
                        'element_type' => 'category',
                    ]);
                }
                if (!empty($input['lang']) && $term_lang && $term_lang !== sanitize_key((string) $input['lang'])) {
                    continue;
                }
                $categories[] = [
                    'id'    => (int) $t->term_id,
                    'name'  => $t->name,
                    'slug'  => $t->slug,
                    'count' => (int) $t->count,
                    'lang'  => $term_lang,
                ];
            }
            return [
                'total'      => count($categories),
                'categories' => $categories,
            ];
        },
        'meta' => ['mcp' => ['public' => true]],
    ]);
});
