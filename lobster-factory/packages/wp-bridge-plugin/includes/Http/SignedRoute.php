<?php
/**
 * SignedRoute — authenticate a signed request, then run the route's work with the key id. A route built on it cannot
 * reach its work without a valid signature and the required scope (tested with real Ed25519 in SignedRouteTest).
 *
 * @package AwareWave\WpBridge\Http
 */

namespace AwareWave\WpBridge\Http;

final class SignedRoute {

	/**
	 * @param callable(string):array{status:int,body:array} $work receives the authenticated key id.
	 * @return array{status:int,body:array,auth:AuthResult}
	 */
	public static function run( RequestAuthenticator $authenticator, SignedRequest $req, string $scope, int $now, callable $work ): array {
		$auth = $authenticator->authenticate( $req, $scope, $now );
		if ( ! $auth->authenticated() ) {
			return array( 'status' => $auth->httpStatus(), 'body' => array( 'ok' => false, 'error' => $auth->reason() ), 'auth' => $auth );
		}
		$out         = $work( (string) $auth->keyId() );
		$out['auth'] = $auth;
		return $out;
	}
}
