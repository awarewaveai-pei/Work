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
}
