<?php
/**
 * M4: ContactUpserter's managed tags and new-contact status, against fake FluentCRM models whose `where` compares like
 * MySQL's _ci collation (case-insensitive), the behaviour that made a hand-typed `Aw·TEST` look like `AW·TEST`.
 */

namespace FluentCrm\App\Models {

	class FakeQuery {
		private $rows;
		public function __construct( array $rows ) { $this->rows = $rows; }
		public function first() { return $this->rows[0] ?? null; }
		public function get() { return new FakeCollection( $this->rows ); }
	}

	class FakeCollection implements \IteratorAggregate {
		private $rows;
		public function __construct( array $rows ) { $this->rows = $rows; }
		public function getIterator(): \ArrayIterator { return new \ArrayIterator( $this->rows ); }
	}

	abstract class FakeTitled {
		public $id;
		public $title;
		public $slug;
		/** @var array<string,list<static>> per class */
		public static $rows = array();
		public static function where( string $col, $val ) {
			$hits = array();
			foreach ( static::$rows[ static::class ] ?? array() as $r ) {
				if ( mb_strtolower( (string) $r->$col ) === mb_strtolower( (string) $val ) ) {   // _ci
					$hits[] = $r;
				}
			}
			return new FakeQuery( $hits );
		}
		public static function create( array $data ) {
			$r = new static();
			$r->id = 100 + count( static::$rows[ static::class ] ?? array() );
			$r->title = $data['title'];
			$r->slug  = $data['slug'];
			static::$rows[ static::class ][] = $r;
			return $r;
		}
	}
	class Tag extends FakeTitled {}
	class Lists extends FakeTitled {}

	class Subscriber {
		public $id;
		public $email;
		public $status;
		/** @var list<int> */
		public $tagIds = array();
		/** @var list<self> */
		public static $all = array();
		public static function where( string $col, $val ) {
			foreach ( self::$all as $s ) {
				if ( $s->$col === $val ) {
					return new FakeQuery( array( $s ) );
				}
			}
			return new FakeQuery( array() );
		}
		public static function create( array $data ) {
			$s = new self();
			$s->id = count( self::$all ) + 1;
			$s->email = $data['email'];
			$s->status = $data['status'];
			self::$all[] = $s;
			return $s;
		}
		public function tags() {
			$rows = array_values( array_filter( Tag::$rows[ Tag::class ] ?? array(), function ( $t ) { return in_array( $t->id, $this->tagIds, true ); } ) );
			return new FakeQuery( $rows );
		}
		public function attachTags( array $ids ) { $this->tagIds = array_values( array_unique( array_merge( $this->tagIds, $ids ) ) ); }
		public function detachTags( array $ids ) { $this->tagIds = array_values( array_diff( $this->tagIds, $ids ) ); }
		public function attachLists( array $ids ) {}
		public function fill( array $p ) {}
		public function save() {}
	}
}

namespace {

	use AwareWave\WpBridge\Crm\ContactUpserter;
	use FluentCrm\App\Models\Subscriber;
	use FluentCrm\App\Models\Tag;
	use PHPUnit\Framework\TestCase;

	if ( ! function_exists( 'is_email' ) ) {
		function is_email( $e ) { return strpos( (string) $e, '@' ) !== false ? $e : false; }
	}
	if ( ! function_exists( 'sanitize_title' ) ) {
		function sanitize_title( $t ) { return strtolower( rawurlencode( (string) $t ) ); }
	}

	final class ContactUpserterTest extends TestCase {

		protected function setUp(): void {
			Tag::$rows = array();
			Subscriber::$all = array();
		}

		private function titles( string $email ): array {
			$t = array();
			foreach ( Subscriber::where( 'email', $email )->first()->tags()->get() as $row ) {
				$t[] = $row->title;
			}
			sort( $t );
			return $t;
		}

		public function test_a_hand_typed_tag_differing_only_in_case_is_not_taken_for_the_managed_one(): void {
			$up   = new ContactUpserter();
			$hand = Tag::create( array( 'title' => 'Aw·TEST', 'slug' => sanitize_title( 'Aw·TEST' ) ) );
			$up->upsert( array( 'email' => 'a@example.com' ) );
			Subscriber::where( 'email', 'a@example.com' )->first()->attachTags( array( $hand->id ) );

			$r = $up->upsert( array( 'email' => 'a@example.com', 'tags' => array( 'AW·TEST' ), 'managed_tag_prefix' => 'AW·' ) );
			$this->assertSame( 1, $r['tags_attached'] );
			$this->assertSame( array( 'AW·TEST', 'Aw·TEST' ), $this->titles( 'a@example.com' ) );
			$managed = array_values( array_filter( Tag::$rows[ Tag::class ], function ( $t ) { return $t->title === 'AW·TEST'; } ) )[0];
			$this->assertNotSame( $hand->slug, $managed->slug );   // no duplicate slug

			// the managed tag can still be removed; the hand-typed one stays
			$r = $up->upsert( array( 'email' => 'a@example.com', 'tags' => array(), 'managed_tag_prefix' => 'AW·' ) );
			$this->assertSame( 1, $r['tags_detached'] );
			$this->assertSame( array( 'Aw·TEST' ), $this->titles( 'a@example.com' ) );
		}

		public function test_new_contact_status_is_subscribed_by_default_transactional_on_request_and_nothing_else(): void {
			$up = new ContactUpserter();
			$this->assertSame( 'committed', $up->upsert( array( 'email' => 't@example.com', 'new_contact_status' => 'transactional' ) )['status'] );
			$this->assertSame( 'transactional', Subscriber::where( 'email', 't@example.com' )->first()->status );
			$up->upsert( array( 'email' => 'd@example.com' ) );
			$this->assertSame( 'subscribed', Subscriber::where( 'email', 'd@example.com' )->first()->status );
			$bad = $up->upsert( array( 'email' => 'x@example.com', 'new_contact_status' => 'pending' ) );
			$this->assertSame( array( 'failed', 'bad_status' ), array( $bad['status'], $bad['reason'] ) );
			$this->assertNull( Subscriber::where( 'email', 'x@example.com' )->first() );
		}
	}
}
