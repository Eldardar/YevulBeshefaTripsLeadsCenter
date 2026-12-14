
/* ==========================================================================
   CRM integration (טיולים בשפע CRM) – appended to the "Sini" theme functions.php
   Forwards selected Contact Form 7 submissions to the CRM (/api/webhooks/lead), and the trip registration
   (checkout) step by step plus its order to /api/webhooks/checkout.
   Settings → CRM: CRM address, API key (WEBHOOK_API_KEY) and which form IDs to forward.
   Submissions are still stored in WordPress by the CF7 DB plugin.
   Source of truth: wordpress/crm-integration.php in the CRM repository.
   ========================================================================== */

if ( ! function_exists( 'earth_crm_settings_init' ) ) {

	function earth_crm_settings_init() {
		register_setting( 'earth_crm', 'earth_crm_url', array( 'type' => 'string', 'sanitize_callback' => 'esc_url_raw' ) );
		register_setting( 'earth_crm', 'earth_crm_api_key', array( 'type' => 'string', 'sanitize_callback' => 'earth_crm_sanitize_key' ) );
		register_setting( 'earth_crm', 'earth_crm_form_ids', array( 'type' => 'string', 'sanitize_callback' => 'earth_crm_sanitize_ids' ) );
	}
	add_action( 'admin_init', 'earth_crm_settings_init' );

	// An empty key field on save keeps the stored key
	function earth_crm_sanitize_key( $value ) {
		$value = trim( (string) $value );
		return '' === $value ? (string) get_option( 'earth_crm_api_key', '' ) : sanitize_text_field( $value );
	}

	function earth_crm_sanitize_ids( $value ) {
		$ids = array_filter( array_map( 'absint', preg_split( '/[\s,]+/', (string) $value ) ) );
		return implode( ',', $ids );
	}

	function earth_crm_menu() {
		add_options_page( 'CRM', 'CRM', 'manage_options', 'earth-crm', 'earth_crm_settings_page' );
	}
	add_action( 'admin_menu', 'earth_crm_menu' );

	function earth_crm_settings_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$has_key = '' !== (string) get_option( 'earth_crm_api_key', '' );
		$last    = (string) get_option( 'earth_crm_last_result', '' );
		?>
		<div class="wrap">
			<h1>חיבור ל-CRM</h1>
			<p>טפסי Contact Form 7 שנבחרו נשלחים ל-CRM כליד, בנוסף לשמירה ב-CF7 DB.</p>
			<p>ההרשמה לטיול (עמוד התשלום) נשלחת ל-CRM בכל מעבר שלב, וההזמנה נשלחת כשהיא נוצרת ובכל שינוי סטטוס. פרטי דרכון נשלחים רק עם ההזמנה.</p>
			<form method="post" action="options.php">
				<?php settings_fields( 'earth_crm' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="earth_crm_url">כתובת ה-CRM</label></th>
						<td><input name="earth_crm_url" id="earth_crm_url" type="url" class="regular-text" dir="ltr" value="<?php echo esc_attr( get_option( 'earth_crm_url', '' ) ); ?>" placeholder="https://crm.example.com"></td>
					</tr>
					<tr>
						<th scope="row"><label for="earth_crm_api_key">מפתח API (WEBHOOK_API_KEY)</label></th>
						<td>
							<input name="earth_crm_api_key" id="earth_crm_api_key" type="password" class="regular-text" dir="ltr" autocomplete="new-password" value="">
							<p class="description"><?php echo $has_key ? 'מפתח שמור. השאירו ריק כדי לא לשנות.' : 'טרם הוגדר מפתח.'; ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="earth_crm_form_ids">מזהי טפסים לשליחה</label></th>
						<td>
							<input name="earth_crm_form_ids" id="earth_crm_form_ids" type="text" class="regular-text" dir="ltr" value="<?php echo esc_attr( get_option( 'earth_crm_form_ids', '' ) ); ?>">
							<p class="description">מספרי הטפסים מתפריט "צור קשר", מופרדים בפסיק.</p>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
			<?php if ( $last ) : ?>
				<p><strong>שליחה אחרונה (טפסים):</strong> <?php echo esc_html( $last ); ?></p>
			<?php endif; ?>
			<?php $last_checkout = (string) get_option( 'earth_crm_checkout_last_result', '' ); ?>
			<?php if ( $last_checkout ) : ?>
				<p><strong>שליחה אחרונה (הרשמה לטיול):</strong> <?php echo esc_html( $last_checkout ); ?></p>
			<?php endif; ?>
		</div>
		<?php
	}

	// First non-empty posted value among the given field names
	function earth_crm_posted( $data, $keys ) {
		foreach ( $keys as $k ) {
			if ( isset( $data[ $k ] ) ) {
				$v = is_array( $data[ $k ] ) ? implode( ', ', array_filter( array_map( 'strval', $data[ $k ] ) ) ) : trim( (string) $data[ $k ] );
				if ( '' !== $v ) {
					return $v;
				}
			}
		}
		return '';
	}

	function earth_crm_forward_cf7( $contact_form ) {
		$url = (string) get_option( 'earth_crm_url', '' );
		$key = (string) get_option( 'earth_crm_api_key', '' );
		$ids = array_map( 'intval', explode( ',', (string) get_option( 'earth_crm_form_ids', '' ) ) );
		if ( '' === $url || '' === $key || ! in_array( (int) $contact_form->id(), $ids, true ) || ! class_exists( 'WPCF7_Submission' ) ) {
			return;
		}
		$submission = WPCF7_Submission::get_instance();
		if ( ! $submission ) {
			return;
		}
		$data = $submission->get_posted_data();

		// Product page = trip. Raw title (no texturize) so it matches the WooCommerce order item names.
		$post_id = (int) $submission->get_meta( 'container_post_id' );
		$is_trip = $post_id && 'product' === get_post_type( $post_id );
		$title   = $post_id ? (string) get_post_field( 'post_title', $post_id, 'raw' ) : '';
		$message = trim( earth_crm_posted( $data, array( 'subject' ) ) . "\n" . earth_crm_posted( $data, array( 'Message', 'message', 'your-message' ) ) );

		$body = array(
			'firstName'    => earth_crm_posted( $data, array( 'firstName', 'first_name' ) ),
			'fullName'     => earth_crm_posted( $data, array( 'First_Name', 'fullName', 'your-name', 'name' ) ),
			'lastName'     => earth_crm_posted( $data, array( 'lastName', 'last_name' ) ),
			'phone'        => earth_crm_posted( $data, array( 'phone', 'tel', 'your-phone', 'Phone' ) ),
			'email'        => earth_crm_posted( $data, array( 'email', 'Email', 'your-email' ) ),
			'message'      => $message,
			'consent'      => '' !== earth_crm_posted( $data, array( 'consent', 'checkbox', 'confirm_subscription', 'acceptance' ) ),
			'source'       => '' === $message ? 'WEBSITE_FORM' : 'WEBSITE_CONTACT',
			'sourceDetail' => trim( $contact_form->title() . ( $title ? ' · ' . $title : '' ) ),
		);
		if ( $is_trip ) {
			$body['tripName'] = $title;
		}

		$response = wp_remote_post(
			trailingslashit( $url ) . 'api/webhooks/lead',
			array(
				'timeout' => 8,
				'headers' => array(
					'Content-Type' => 'application/json',
					'x-api-key'    => $key,
				),
				'body'    => wp_json_encode( $body ),
			)
		);
		$code = is_wp_error( $response ) ? $response->get_error_message() : (int) wp_remote_retrieve_response_code( $response );
		$ok   = ! is_wp_error( $response ) && $code >= 200 && $code < 300;
		$info = $ok ? 'OK' : 'שגיאה ' . $code . ( is_wp_error( $response ) ? '' : ' ' . mb_substr( wp_strip_all_tags( wp_remote_retrieve_body( $response ) ), 0, 200 ) );
		update_option( 'earth_crm_last_result', current_time( 'mysql' ) . ' · ' . $contact_form->title() . ' · ' . $info, false );
		if ( ! $ok ) {
			error_log( 'earth_crm: lead forward failed: ' . $info );
		}
	}
	add_action( 'wpcf7_before_send_mail', 'earth_crm_forward_cf7', 20, 1 );
}

if ( ! function_exists( 'earth_crm_checkout_send' ) ) {

	// Sends one registration event to the CRM; remembers the outcome for the settings page
	function earth_crm_checkout_send( $body, $what ) {
		$url = (string) get_option( 'earth_crm_url', '' );
		$key = (string) get_option( 'earth_crm_api_key', '' );
		if ( '' === $url || '' === $key ) {
			return false;
		}
		$response = wp_remote_post(
			trailingslashit( $url ) . 'api/webhooks/checkout',
			array(
				'timeout' => 6,
				'headers' => array(
					'Content-Type' => 'application/json',
					'x-api-key'    => $key,
				),
				'body'    => wp_json_encode( $body ),
			)
		);
		$code = is_wp_error( $response ) ? $response->get_error_message() : (int) wp_remote_retrieve_response_code( $response );
		$ok   = ! is_wp_error( $response ) && $code >= 200 && $code < 300;
		$info = $ok ? 'OK' : 'שגיאה ' . $code . ( is_wp_error( $response ) ? '' : ' ' . mb_substr( wp_strip_all_tags( wp_remote_retrieve_body( $response ) ), 0, 200 ) );
		update_option( 'earth_crm_checkout_last_result', current_time( 'mysql' ) . ' · ' . $what . ' · ' . $info, false );
		if ( ! $ok ) {
			error_log( 'earth_crm: checkout forward failed (' . $what . '): ' . $info );
		}
		return $ok;
	}

	function earth_crm_checkout_token( $v ) {
		$v = (string) $v;
		return preg_match( '/^[A-Za-z0-9_-]{8,100}$/', $v ) ? $v : '';
	}

	// ---- Steps: a small script on the checkout page reports each step the visitor moves on to ----

	function earth_crm_checkout_script() {
		if ( ! function_exists( 'is_checkout' ) || ! is_checkout() || is_order_received_page() ) {
			return;
		}
		if ( '' === (string) get_option( 'earth_crm_url', '' ) || '' === (string) get_option( 'earth_crm_api_key', '' ) ) {
			return;
		}
		$config = array(
			'url'   => admin_url( 'admin-ajax.php?action=earth_crm_checkout_step' ),
			'nonce' => wp_create_nonce( 'earth_crm_checkout' ),
		);
		?>
<script>
(function () {
	var cfg = <?php echo wp_json_encode( $config ); ?>;
	// Passport details go with the order only, never with a step
	var SKIP = /^(passenger_passport_|passenger_surname_english|passenger_firstname_english|passenger_gender|passenger_dob|agree\[|payment_method|woocommerce-|_wp|_wpnonce|terms)/;
	var token;
	try { token = sessionStorage.getItem('earth_crm_token'); } catch (e) {}
	if (!token) {
		token = 'wp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
		try { sessionStorage.setItem('earth_crm_token', token); } catch (e) {}
	}
	var sent = {};
	function form() { return document.querySelector('form.checkout'); }
	function ensureTokenField() {
		var f = form();
		if (!f || f.querySelector('input[name="earth_crm_token"]')) return;
		var i = document.createElement('input');
		i.type = 'hidden'; i.name = 'earth_crm_token'; i.value = token;
		f.appendChild(i);
	}
	function fields() {
		var out = {}, f = form();
		if (!f) return out;
		var els = f.querySelectorAll('input, select, textarea');
		for (var k = 0; k < els.length; k++) {
			var el = els[k], n = el.name;
			if (!n || el.type === 'file' || el.type === 'password' || SKIP.test(n)) continue;
			if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
			var v = el.tagName === 'SELECT' && el.multiple ? Array.prototype.map.call(el.selectedOptions, function (o) { return o.value; }).join(',') : el.value;
			var key = n.replace(/\[\]$/, '');
			if (/\[\]$/.test(n)) { (out[key] = out[key] || []).push(v); } else { out[key] = v; }
		}
		return out;
	}
	function current() {
		var blocks = document.querySelectorAll('[id^="book_form_"]'), step = 0, label = '';
		for (var k = 0; k < blocks.length; k++) {
			if (blocks[k].offsetParent === null) continue;
			var n = parseInt(blocks[k].id.replace('book_form_', ''), 10) || 0;
			if (n > step) {
				step = n;
				// Finished steps stay marked active in the tab bar: the current one is the last
				var act = blocks[k].querySelectorAll('.tab_head li.active');
				var li = act.length ? act[act.length - 1] : blocks[k].querySelector('.from-title');
				label = li ? li.textContent.replace(/\s+/g, ' ').trim() : '';
			}
		}
		// Step 1 has two parts: the contact details are done once the second part opens
		if (step === 1) {
			var part = document.querySelector('.form-setep-1-part-1.active');
			if (!part) return null;
		}
		return step ? { step: step, label: label } : null;
	}
	function send(c) {
		var body = JSON.stringify({ token: token, nonce: cfg.nonce, step: c.step, stepLabel: c.label, fields: fields() });
		try {
			fetch(cfg.url, { method: 'POST', credentials: 'same-origin', keepalive: body.length < 60000, headers: { 'Content-Type': 'application/json' }, body: body }).catch(function () {});
		} catch (e) {}
	}
	setInterval(function () {
		try {
			ensureTokenField();
			var c = current();
			if (!c || sent[c.step]) return;
			sent[c.step] = true;
			send(c);
		} catch (e) {}
	}, 800);
})();
</script>
		<?php
	}
	add_action( 'wp_footer', 'earth_crm_checkout_script', 50 );

	function earth_crm_checkout_step() {
		$raw  = file_get_contents( 'php://input', false, null, 0, 100000 );
		$data = json_decode( (string) $raw, true );
		if ( ! is_array( $data ) || ! wp_verify_nonce( isset( $data['nonce'] ) ? $data['nonce'] : '', 'earth_crm_checkout' ) ) {
			wp_send_json_error( 'bad request', 400 );
		}
		$token = earth_crm_checkout_token( isset( $data['token'] ) ? $data['token'] : '' );
		if ( '' === $token ) {
			wp_send_json_error( 'bad token', 400 );
		}
		// At most 30 steps per registration in 10 minutes
		$count_key = 'earth_crm_steps_' . md5( $token );
		$count     = (int) get_transient( $count_key );
		if ( $count > 30 ) {
			wp_send_json_error( 'too many', 429 );
		}
		set_transient( $count_key, $count + 1, 10 * MINUTE_IN_SECONDS );

		// The trip and date come from the cart, not from the browser
		$product_name   = '';
		$departure_date = '';
		if ( function_exists( 'WC' ) && WC()->cart ) {
			foreach ( WC()->cart->get_cart() as $item ) {
				$product_name   = (string) get_post_field( 'post_title', (int) $item['product_id'], 'raw' );
				$departure_date = isset( $item['custom_data']['departure_date'] ) ? (string) $item['custom_data']['departure_date'] : '';
				break;
			}
		}
		$fields = isset( $data['fields'] ) && is_array( $data['fields'] ) ? $data['fields'] : array();
		earth_crm_checkout_send(
			array(
				'kind'          => 'step',
				'token'         => $token,
				'step'          => isset( $data['step'] ) ? (int) $data['step'] : 1,
				'stepLabel'     => isset( $data['stepLabel'] ) ? sanitize_text_field( (string) $data['stepLabel'] ) : '',
				'productName'   => $product_name,
				'departureDate' => $departure_date,
				'fields'        => $fields,
			),
			'שלב ' . ( isset( $data['step'] ) ? (int) $data['step'] : 1 )
		);
		wp_send_json_success();
	}
	add_action( 'wp_ajax_earth_crm_checkout_step', 'earth_crm_checkout_step' );
	add_action( 'wp_ajax_nopriv_earth_crm_checkout_step', 'earth_crm_checkout_step' );

	// ---- The order: when it is placed (after the theme saved the travelers) and on every status change ----

	function earth_crm_order_payload( $order ) {
		$items = array();
		foreach ( $order->get_items() as $item_id => $item ) {
			$meta = array();
			foreach ( $item->get_meta_data() as $m ) {
				$meta[] = array( 'key' => $m->key, 'value' => $m->value );
			}
			$items[] = array(
				'id'         => (int) $item_id,
				'name'       => (string) get_post_field( 'post_title', (int) $item->get_product_id(), 'raw' ),
				'product_id' => (int) $item->get_product_id(),
				'quantity'   => (int) $item->get_quantity(),
				'total'      => (string) $item->get_total(),
				'total_tax'  => (string) $item->get_total_tax(),
				'meta_data'  => $meta,
			);
		}
		// The theme's registration fields, saved as order meta
		$keys = array(
			'emergency_name', 'emergency_phone', 'trip_total_pax', 'book_self_radio',
			'passenger_first_name', 'passenger_last_name', 'passenger_medical', 'passenger_food', 'passenger_note',
			'passenger_passport_citizenship', 'passenger_surname_english', 'passenger_firstname_english', 'passenger_gender',
			'passenger_passport_number', 'passenger_dob', 'passenger_passport_date', 'passenger_passport_expire_date', 'passenger_passport_issue_place',
			'passenger_flight_class', 'passenger_flight_seat', 'passenger_flight_baggage', 'passenger_flight_food', 'passenger_flight_cancel',
			'room_size', 'room_type', 'passengers_in_room',
		);
		$meta = array();
		foreach ( $keys as $k ) {
			$v = $order->get_meta( $k );
			if ( '' === $v || null === $v ) {
				$v = get_post_meta( $order->get_id(), $k, true );
			}
			if ( '' !== $v && null !== $v ) {
				$meta[] = array( 'key' => $k, 'value' => $v );
			}
		}
		return array(
			'id'                   => (int) $order->get_id(),
			'number'               => (string) $order->get_order_number(),
			'status'               => (string) $order->get_status(),
			'currency'             => (string) $order->get_currency(),
			'customer_note'        => (string) $order->get_customer_note(),
			'payment_method_title' => (string) $order->get_payment_method_title(),
			'billing'              => array(
				'first_name' => (string) $order->get_billing_first_name(),
				'last_name'  => (string) $order->get_billing_last_name(),
				'phone'      => (string) $order->get_billing_phone(),
				'email'      => (string) $order->get_billing_email(),
				'city'       => (string) $order->get_billing_city(),
			),
			'line_items'           => $items,
			'meta_data'            => $meta,
		);
	}

	function earth_crm_forward_order( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}
		earth_crm_checkout_send(
			array(
				'kind'  => 'order',
				'token' => (string) $order->get_meta( '_earth_crm_token' ),
				'order' => earth_crm_order_payload( $order ),
			),
			'הזמנה #' . $order->get_order_number() . ' (' . $order->get_status() . ')'
		);
	}

	// Placed: keep the registration's token, then send (the theme saves the travelers at priority 10)
	function earth_crm_order_placed( $order_id ) {
		$token = earth_crm_checkout_token( isset( $_POST['earth_crm_token'] ) ? wp_unslash( $_POST['earth_crm_token'] ) : '' );
		if ( '' !== $token ) {
			$order = wc_get_order( $order_id );
			if ( $order ) {
				$order->update_meta_data( '_earth_crm_token', $token );
				$order->save_meta_data();
			}
		}
		earth_crm_forward_order( $order_id );
	}
	add_action( 'woocommerce_checkout_update_order_meta', 'earth_crm_order_placed', 99, 1 );

	function earth_crm_order_status_changed( $order_id, $from, $to ) {
		earth_crm_forward_order( $order_id );
	}
	add_action( 'woocommerce_order_status_changed', 'earth_crm_order_status_changed', 20, 3 );
}
