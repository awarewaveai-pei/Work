<?php
/**
 * CrmMemberTag: a verified member is tagged 已驗證會員 in FluentCRM; one with no contact yet is made one that is never
 * marked subscribed (no consent was given for newsletters).
 */

namespace AwareWave\Store\Tests;

use AwareWave\Store\CrmMemberTag;
use PHPUnit\Framework\TestCase;

final class FakeCrmTags {
	public $imported = array();
	public function importBulk( array $items ) {
		$this->imported[] = $items;
		return array( (object) array( 'id' => 12 ) );
	}
}

final class FakeCrmContact {
	public $attached = array();
	public function attachTags( array $ids ) {
		$this->attached[] = $ids;
	}
}

final class FakeCrmContacts {
	public $existing = array();
	public $created  = array();
	public function getContact( string $email ) {
		return $this->existing[ $email ] ?? null;
	}
	public function createOrUpdate( array $data ) {
		$this->created[] = $data;
	}
}

final class CrmMemberTagTest extends TestCase {

	public function testExistingContactGetsTheTagAndNothingIsCreated(): void {
		$tags     = new FakeCrmTags();
		$contacts = new FakeCrmContacts();
		$mei      = new FakeCrmContact();
		$contacts->existing['mei@example.com'] = $mei;

		CrmMemberTag::apply( 'mei@example.com', '小美', 7, $tags, $contacts );

		$this->assertSame( array( array( CrmMemberTag::TAG ) ), $tags->imported );
		$this->assertSame( array( array( 12 ) ), $mei->attached );
		$this->assertSame( array(), $contacts->created );
	}

	public function testNewContactIsTransactionalNeverSubscribed(): void {
		$contacts = new FakeCrmContacts();

		CrmMemberTag::apply( 'new@example.com', '阿新', 9, new FakeCrmTags(), $contacts );

		$this->assertCount( 1, $contacts->created );
		$this->assertSame( 'transactional', $contacts->created[0]['status'] );
		$this->assertSame( array( 12 ), $contacts->created[0]['tags'] );
		$this->assertSame( 9, $contacts->created[0]['user_id'] );
	}

	public function testNoTagRowsWritesNothingAndSaysSo(): void {
		$tags     = new class() { public function importBulk( array $items ) { return array(); } };
		$contacts = new FakeCrmContacts();
		$mei      = new FakeCrmContact();
		$contacts->existing['mei@example.com'] = $mei;

		$this->assertFalse( CrmMemberTag::apply( 'mei@example.com', '小美', 7, $tags, $contacts ) );
		$this->assertSame( array(), $mei->attached );
		$this->assertSame( array(), $contacts->created );
	}
}
