<?php
/**
 * M4 member sync: a user who is not a member (an administrator) is never given or stripped of the TEST role.
 */

use AwareWave\Store\MemberSync;
use PHPUnit\Framework\TestCase;

final class MemberSyncFakeUser {
	/** @var list<string> */
	public $roles;
	public $user_email;
	/** @var list<string> */
	public $writes = array();
	public function __construct( array $roles, string $email ) {
		$this->roles      = $roles;
		$this->user_email = $email;
	}
	public function add_role( string $r ): void {
		$this->writes[] = "+$r";
		$this->roles[]  = $r;
	}
	public function remove_role( string $r ): void {
		$this->writes[] = "-$r";
		$this->roles    = array_values( array_diff( $this->roles, array( $r ) ) );
	}
}

final class MemberSyncTest extends TestCase {

	public function test_a_non_member_is_skipped_and_never_written(): void {
		$users = array(
			1 => new MemberSyncFakeUser( array( 'administrator', MemberSync::ROLE ), 'admin@example.com' ),
			2 => new MemberSyncFakeUser( array( 'administrator' ), 'admin2@example.com' ),
			7 => new MemberSyncFakeUser( array( 'customer' ), 'member@example.com' ),
		);
		$lookup = function ( int $id ) use ( $users ) { return $users[ $id ] ?? false; };

		$out = MemberSync::apply( array( 1 => false, 2 => true, 7 => true, 9 => true ), $lookup );

		$this->assertSame( array( 1, 2 ), $out['skipped'] );
		$this->assertSame( array( 9 ), $out['missing'] );
		$this->assertSame( array(), $users[1]->writes );
		$this->assertSame( array(), $users[2]->writes );
		$this->assertSame( array( '+' . MemberSync::ROLE ), $users[7]->writes );
		$this->assertSame( array( array( 'wp_user_id' => 7, 'email' => 'member@example.com', 'test' => true, 'changed' => true ) ), $out['users'] );
	}

	public function test_an_administrator_who_is_also_a_customer_is_skipped(): void {
		$both   = new MemberSyncFakeUser( array( 'administrator', 'customer' ), 'boss@example.com' );
		$lookup = function ( int $id ) use ( $both ) { return $id === 3 ? $both : false; };

		$out = MemberSync::apply( array( 3 => true ), $lookup );

		$this->assertSame( array( 3 ), $out['skipped'] );
		$this->assertSame( array(), $out['users'] );   // no email answered either
		$this->assertSame( array(), $both->writes );
	}

	public function test_a_subscriber_is_a_member_but_a_subscriber_who_is_also_an_editor_is_not(): void {
		$sub    = new MemberSyncFakeUser( array( 'subscriber' ), 'sub@example.com' );
		$editor = new MemberSyncFakeUser( array( 'subscriber', 'editor' ), 'ed@example.com' );
		$lookup = function ( int $id ) use ( $sub, $editor ) { return array( 4 => $sub, 5 => $editor )[ $id ] ?? false; };

		$out = MemberSync::apply( array( 4 => true, 5 => true ), $lookup );

		$this->assertSame( array( '+' . MemberSync::ROLE ), $sub->writes );
		$this->assertSame( array( 4 ), array_column( $out['users'], 'wp_user_id' ) );
		$this->assertSame( array( 5 ), $out['skipped'] );
		$this->assertSame( array(), $editor->writes );
	}

	public function test_a_signature_is_accepted_once(): void {
		$store = array();
		$get   = function ( string $k ) use ( &$store ) { return $store[ $k ] ?? false; };
		$set   = function ( string $k, $v, int $ttl ) use ( &$store ) { $store[ $k ] = $v; return true; };

		$this->assertTrue( MemberSync::claim( 'sig-a', $get, $set ) );
		$this->assertFalse( MemberSync::claim( 'sig-a', $get, $set ) );
		$this->assertTrue( MemberSync::claim( 'sig-b', $get, $set ) );
	}
}
