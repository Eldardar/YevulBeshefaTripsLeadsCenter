
/* ==========================================================================
   Facebook (Meta) domain verification – appended to the "Sini" theme functions.php
   Prints Meta's verification tag in <head> so Business Manager can verify earth-tours.co.il.
   Keep it in place after verifying: Meta re-checks the tag periodically.
   Source of truth: wordpress/facebook-domain-verification.php in the CRM repository.
   ========================================================================== */

if ( ! function_exists( 'earth_facebook_domain_verification' ) ) {
	function earth_facebook_domain_verification() {
		echo '<meta name="facebook-domain-verification" content="bgrbqvh7g7q25g6esx2tzu1a8exkyo" />' . "\n";
	}
	add_action( 'wp_head', 'earth_facebook_domain_verification', 1 );
}
