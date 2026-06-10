"""
Seed a local or Elastic Cloud Elasticsearch instance with realistic demo data.

Usage:
  ES_URL=http://localhost:9200 python seed/seed_demo_data.py
  python seed/seed_demo_data.py --url http://localhost:9200 --api-key ""
"""

import argparse
import os
import random
import sys
import uuid
from datetime import datetime, timedelta, timezone

try:
    from elasticsearch import Elasticsearch, helpers
except ImportError:
    print("ERROR: elasticsearch package not installed. Run: pip install elasticsearch==8.13.0")
    sys.exit(1)

PRODUCTS = [
    # Shoes — intentionally mixed terminology to create synonym problems
    {"name": "Nike Air Max 270", "category": "running shoes", "brand": "Nike", "price": 150.00,
     "tags": ["running shoes", "athletic", "cushioned"], "description": "Premium running shoe with Air Max cushioning."},
    {"name": "Adidas Ultraboost 22", "category": "running shoes", "brand": "Adidas", "price": 180.00,
     "tags": ["running shoes", "boost", "performance"], "description": "High-performance running shoe with Boost midsole."},
    {"name": "New Balance 990v5", "category": "running shoes", "brand": "New Balance", "price": 175.00,
     "tags": ["running shoes", "made in USA", "premium"], "description": "Classic made-in-USA running shoe."},
    {"name": "Brooks Ghost 15", "category": "running shoes", "brand": "Brooks", "price": 140.00,
     "tags": ["running shoes", "neutral", "road"], "description": "Versatile everyday running shoe."},
    {"name": "ASICS Gel-Kayano 29", "category": "running shoes", "brand": "ASICS", "price": 160.00,
     "tags": ["running shoes", "stability", "gel"], "description": "Stability running shoe with GEL technology."},
    {"name": "Saucony Kinvara 13", "category": "running shoes", "brand": "Saucony", "price": 110.00,
     "tags": ["running shoes", "lightweight", "responsive"], "description": "Lightweight speed training shoe."},
    {"name": "Hoka Clifton 9", "category": "running shoes", "brand": "Hoka", "price": 130.00,
     "tags": ["running shoes", "max cushion", "daily trainer"], "description": "Maximum cushion daily trainer."},
    {"name": "On Cloudmonster", "category": "running shoes", "brand": "On", "price": 160.00,
     "tags": ["running shoes", "cloudtec", "swiss"], "description": "Swiss-engineered maximum cushion shoe."},
    {"name": "Converse Chuck Taylor All Star", "category": "sneakers", "brand": "Converse", "price": 65.00,
     "tags": ["sneakers", "casual", "classic", "canvas"], "description": "Iconic canvas sneaker since 1917."},
    {"name": "Vans Old Skool", "category": "sneakers", "brand": "Vans", "price": 70.00,
     "tags": ["sneakers", "skate", "casual", "stripe"], "description": "Classic skate-inspired low-top sneaker."},
    {"name": "Puma RS-X", "category": "sneakers", "brand": "Puma", "price": 90.00,
     "tags": ["sneakers", "retro", "chunky", "bold"], "description": "Retro-inspired chunky sneaker."},
    {"name": "Reebok Classic Leather", "category": "sneakers", "brand": "Reebok", "price": 80.00,
     "tags": ["sneakers", "classic", "leather", "heritage"], "description": "Heritage leather sneaker."},

    # Clothing
    {"name": "Levi's 501 Original Jeans", "category": "jeans", "brand": "Levi's", "price": 98.00,
     "tags": ["jeans", "denim", "straight leg", "classic"], "description": "The original straight-leg jeans."},
    {"name": "Levi's 721 High Rise Skinny Jeans", "category": "women's jeans", "brand": "Levi's", "price": 88.00,
     "tags": ["women's jeans", "skinny", "high rise", "denim"], "description": "High-rise skinny jeans for women."},
    {"name": "Gap Slim Fit Jeans", "category": "jeans", "brand": "Gap", "price": 69.00,
     "tags": ["jeans", "slim fit", "stretch denim"], "description": "Modern slim-fit stretch denim jeans."},
    {"name": "Nike Dri-FIT Training T-Shirt", "category": "gym clothing", "brand": "Nike", "price": 35.00,
     "tags": ["gym clothing", "workout gear", "dri-fit", "t-shirt"], "description": "Moisture-wicking training tee."},
    {"name": "Adidas Tiro Track Pants", "category": "gym clothing", "brand": "Adidas", "price": 55.00,
     "tags": ["gym clothing", "workout gear", "track pants", "training"], "description": "Slim-fit training pants."},
    {"name": "Under Armour HeatGear Shorts", "category": "gym clothing", "brand": "Under Armour", "price": 30.00,
     "tags": ["gym clothing", "workout gear", "shorts", "compression"], "description": "Compression training shorts."},
    {"name": "Patagonia Better Sweater Fleece", "category": "fleece", "brand": "Patagonia", "price": 139.00,
     "tags": ["fleece", "sustainable", "outdoor", "warm"], "description": "Recycled fleece zip-up jacket."},
    {"name": "The North Face Thermoball Hoodie", "category": "insulated jacket", "brand": "The North Face", "price": 200.00,
     "tags": ["jacket", "insulated", "winter", "hoodie"], "description": "Lightweight insulated hoodie jacket."},

    # Electronics
    {"name": "Apple AirPods Pro (2nd Gen)", "category": "wireless earbuds", "brand": "Apple", "price": 249.00,
     "tags": ["wireless earbuds", "noise cancelling", "apple", "bluetooth"], "description": "Active noise cancellation wireless earbuds."},
    {"name": "Sony WH-1000XM5 Headphones", "category": "headphones", "brand": "Sony", "price": 349.00,
     "tags": ["headphones", "noise cancelling", "wireless", "over-ear"], "description": "Industry-leading noise cancelling headphones."},
    {"name": "Bose QuietComfort 45", "category": "headphones", "brand": "Bose", "price": 279.00,
     "tags": ["headphones", "noise cancelling", "wireless", "bose"], "description": "Comfortable wireless noise-cancelling headphones."},
    {"name": "Samsung Galaxy Buds2 Pro", "category": "wireless earbuds", "brand": "Samsung", "price": 229.00,
     "tags": ["wireless earbuds", "noise cancelling", "samsung", "bluetooth"], "description": "Intelligent ANC wireless earbuds."},
    {"name": "Anker Soundcore Liberty 4", "category": "wireless earbuds", "brand": "Anker", "price": 99.00,
     "tags": ["wireless earbuds", "budget", "bluetooth", "anker"], "description": "Budget-friendly wireless earbuds."},
    {"name": "Apple Watch Series 9", "category": "smartwatch", "brand": "Apple", "price": 399.00,
     "tags": ["smartwatch", "fitness tracker", "apple", "health"], "description": "Advanced health and fitness smartwatch."},
    {"name": "Garmin Forerunner 255", "category": "running watch", "brand": "Garmin", "price": 349.00,
     "tags": ["running watch", "GPS", "fitness tracker", "garmin"], "description": "GPS running watch with training load insights."},
    {"name": "Fitbit Charge 5", "category": "fitness tracker", "brand": "Fitbit", "price": 149.00,
     "tags": ["fitness tracker", "health", "sleep tracking", "fitbit"], "description": "Advanced fitness and health tracker."},
    {"name": "Logitech MX Master 3S Mouse", "category": "computer accessories", "brand": "Logitech", "price": 99.00,
     "tags": ["mouse", "wireless", "ergonomic", "productivity"], "description": "Advanced wireless ergonomic mouse."},
    {"name": "Keychron K2 Mechanical Keyboard", "category": "computer accessories", "brand": "Keychron", "price": 89.00,
     "tags": ["keyboard", "mechanical", "wireless", "compact"], "description": "Compact wireless mechanical keyboard."},

    # Bags & Accessories
    {"name": "Nike Brasilia Training Backpack", "category": "backpacks", "brand": "Nike", "price": 55.00,
     "tags": ["backpack", "gym bag", "training", "nike"], "description": "Durable training and gym backpack."},
    {"name": "Adidas Defender IV Duffel", "category": "gym bags", "brand": "Adidas", "price": 45.00,
     "tags": ["gym bag", "duffel", "sports bag", "adidas"], "description": "Medium gym duffel bag."},
    {"name": "Osprey Daylite Plus Daypack", "category": "backpacks", "brand": "Osprey", "price": 80.00,
     "tags": ["backpack", "daypack", "hiking", "osprey"], "description": "Versatile everyday and hiking daypack."},
    {"name": "Peak Design Everyday Backpack", "category": "backpacks", "brand": "Peak Design", "price": 299.00,
     "tags": ["backpack", "camera bag", "everyday", "modular"], "description": "Premium modular everyday backpack."},

    # More shoes to reinforce the synonym problem
    {"name": "Nike Pegasus 40 Running Shoe", "category": "running shoes", "brand": "Nike", "price": 130.00,
     "tags": ["running shoes", "daily trainer", "nike", "road"], "description": "Versatile daily training running shoe."},
    {"name": "Adidas Duramo SL", "category": "running shoes", "brand": "Adidas", "price": 75.00,
     "tags": ["running shoes", "budget", "lightweight", "adidas"], "description": "Affordable lightweight running shoe."},
    {"name": "Puma Velocity Nitro 2", "category": "running shoes", "brand": "Puma", "price": 110.00,
     "tags": ["running shoes", "nitro foam", "speed", "puma"], "description": "Responsive running shoe with NITRO foam."},

    # Socks & small items
    {"name": "Balega Hidden Comfort Running Socks", "category": "running socks", "brand": "Balega", "price": 15.00,
     "tags": ["socks", "running socks", "athletic socks", "comfort"], "description": "Premium no-show running socks."},
    {"name": "Bombas Running Ankle Socks", "category": "running socks", "brand": "Bombas", "price": 18.00,
     "tags": ["socks", "running socks", "athletic socks", "blister tab"], "description": "Performance running ankle socks."},
    {"name": "Nike Elite Running Socks", "category": "running socks", "brand": "Nike", "price": 16.00,
     "tags": ["socks", "running socks", "athletic socks", "dri-fit"], "description": "Dri-FIT elite cushioned running socks."},

    # More clothing
    {"name": "Champion Powerblend Hoodie", "category": "hoodies", "brand": "Champion", "price": 55.00,
     "tags": ["hoodie", "sweatshirt", "casual", "champion"], "description": "Classic fleece pullover hoodie."},
    {"name": "Carhartt WIP Chase Sweat", "category": "hoodies", "brand": "Carhartt", "price": 80.00,
     "tags": ["hoodie", "sweatshirt", "streetwear", "carhartt"], "description": "Heavyweight cotton hoodie."},
    {"name": "Uniqlo Ultra Light Down Jacket", "category": "down jacket", "brand": "Uniqlo", "price": 99.00,
     "tags": ["jacket", "down jacket", "packable", "lightweight", "winter"], "description": "Ultra-light packable down jacket."},
    {"name": "Columbia Sportswear Watertight II Rain Jacket", "category": "rain jacket", "brand": "Columbia", "price": 80.00,
     "tags": ["jacket", "rain jacket", "waterproof", "outdoor"], "description": "Packable waterproof rain jacket."},
    {"name": "Smartwool Merino Sport Fleece Wind Jacket", "category": "running jacket", "brand": "Smartwool", "price": 130.00,
     "tags": ["jacket", "running jacket", "merino wool", "wind resistant"], "description": "Merino-blend wind-resistant running jacket."},
    {"name": "Lululemon ABC Jogger", "category": "gym clothing", "brand": "Lululemon", "price": 118.00,
     "tags": ["gym clothing", "workout gear", "joggers", "stretchy"], "description": "Versatile athletic joggers."},
    {"name": "Gymshark Vital Seamless Leggings", "category": "women's gym clothing", "brand": "Gymshark", "price": 55.00,
     "tags": ["gym clothing", "workout gear", "leggings", "seamless", "women"], "description": "Seamless high-waist gym leggings."},
    {"name": "Sweaty Betty Power Leggings", "category": "women's gym clothing", "brand": "Sweaty Betty", "price": 110.00,
     "tags": ["gym clothing", "workout gear", "leggings", "yoga pants", "women"], "description": "High-performance power workout leggings."},
]

# Zero-result queries with realistic frequencies (per day)
ZERO_RESULT_QUERIES = [
    ("trainers", 847),
    ("sneeks", 412),
    ("womens jeans", 389),
    ("NIKE AIR", 201),
    ("adibas", 156),
    ("sport shoes", 143),
    ("runners", 98),
    ("gym shoes", 87),
    ("kicks", 76),
    ("workout gear", 65),
    ("joggers shoes", 54),
    ("athletic footwear", 48),
    ("tenis shoes", 41),
    ("crosstrainers", 38),
    ("excercise shoes", 32),
    ("joging shoes", 28),
    ("athleisure shoes", 25),
    ("fitness footwear", 22),
    ("Addidas shoes", 18),
    ("nikes", 15),
]

# Successful searches
SUCCESSFUL_QUERIES = [
    ("running shoes", 320, 0.18),
    ("nike", 280, 0.22),
    ("adidas", 250, 0.19),
    ("headphones", 190, 0.14),
    ("backpack", 175, 0.16),
    ("jeans", 160, 0.20),
    ("wireless earbuds", 155, 0.13),
    ("hoodie", 140, 0.17),
    ("gym bag", 130, 0.15),
    ("smartwatch", 120, 0.11),
    ("jacket", 115, 0.14),
    ("socks", 110, 0.21),
    ("keyboard", 98, 0.09),
    ("fitbit", 92, 0.12),
    ("leggings", 88, 0.18),
    ("down jacket", 82, 0.14),
    ("garmin watch", 78, 0.16),
    ("converse", 74, 0.22),
    ("vans shoes", 70, 0.19),
    ("sony headphones", 68, 0.13),
    ("apple watch", 65, 0.11),
    ("bose headphones", 62, 0.12),
    ("rain jacket", 58, 0.15),
    ("fleece jacket", 55, 0.13),
    ("running socks", 52, 0.20),
    ("brooks running shoes", 48, 0.17),
    ("hoka shoes", 45, 0.15),
    ("asics", 42, 0.16),
    ("new balance", 40, 0.18),
    ("levi jeans", 38, 0.19),
    ("patagonia", 35, 0.14),
    ("north face", 33, 0.13),
    ("under armour", 30, 0.12),
    ("lululemon", 28, 0.10),
    ("gymshark", 26, 0.14),
    ("mouse", 24, 0.08),
    ("mechanical keyboard", 22, 0.09),
    ("gym shorts", 20, 0.15),
    ("track pants", 18, 0.14),
    ("air max", 16, 0.18),
]

# Low CTR queries (returned results but nobody clicked)
LOW_CTR_QUERIES = [
    ("shoes for gym", 120, 0.02),
    ("running footwear", 95, 0.03),
    ("exercise clothes", 88, 0.02),
    ("sport wear", 76, 0.01),
    ("fitness equipment", 65, 0.02),
    ("shoe for running", 58, 0.03),
    ("womens workout clothes", 52, 0.02),
    ("mens gym clothes", 48, 0.01),
    ("cardio shoes", 42, 0.02),
    ("treadmill shoes", 38, 0.03),
]


def get_client(url: str, api_key: str) -> Elasticsearch:
    if api_key:
        return Elasticsearch(url, api_key=api_key, verify_certs=False)
    return Elasticsearch(url, verify_certs=False)


def create_products_index(es: Elasticsearch) -> None:
    mapping = {
        "mappings": {
            "properties": {
                "name":        {"type": "text", "analyzer": "english"},
                "category":    {"type": "keyword"},
                "brand":       {"type": "keyword"},
                "price":       {"type": "float"},
                "tags":        {"type": "keyword"},
                "description": {"type": "text", "analyzer": "english"},
            }
        }
    }
    if es.indices.exists(index="products"):
        es.indices.delete(index="products")
        print("  Deleted existing 'products' index.")
    es.indices.create(index="products", body=mapping)
    print("  Created 'products' index.")


def seed_products(es: Elasticsearch) -> None:
    actions = [
        {
            "_index": "products",
            "_id":    str(i + 1),
            "_source": product,
        }
        for i, product in enumerate(PRODUCTS)
    ]
    helpers.bulk(es, actions)
    es.indices.refresh(index="products")
    print(f"  Indexed {len(PRODUCTS)} products.")


def create_search_logs_index(es: Elasticsearch) -> None:
    mapping = {
        "mappings": {
            "properties": {
                "query_term":         {"type": "keyword"},
                "timestamp":          {"type": "date"},
                "results_count":      {"type": "integer"},
                "click_through_rate": {"type": "float"},
                "session_id":         {"type": "keyword"},
            }
        }
    }
    if es.indices.exists(index="search-logs"):
        es.indices.delete(index="search-logs")
        print("  Deleted existing 'search-logs' index.")
    es.indices.create(index="search-logs", body=mapping)
    print("  Created 'search-logs' index.")


def random_ts(days_ago_max: int = 30) -> str:
    now = datetime.now(tz=timezone.utc)
    delta = timedelta(
        days=random.uniform(0, days_ago_max),
        hours=random.uniform(0, 23),
        minutes=random.uniform(0, 59),
        seconds=random.uniform(0, 59),
    )
    return (now - delta).isoformat()


def seed_search_logs(es: Elasticsearch) -> int:
    docs = []

    # Zero-result queries
    for query, daily_freq in ZERO_RESULT_QUERIES:
        monthly = daily_freq  # treat as approx monthly events in our seed
        count = max(1, monthly // 10)  # create representative events
        for _ in range(count):
            docs.append({
                "query_term":         query,
                "timestamp":          random_ts(),
                "results_count":      0,
                "click_through_rate": 0.0,
                "session_id":         str(uuid.uuid4()),
            })

    # Successful searches
    for query, daily_freq, ctr in SUCCESSFUL_QUERIES:
        count = max(1, daily_freq // 15)
        for _ in range(count):
            docs.append({
                "query_term":         query,
                "timestamp":          random_ts(),
                "results_count":      random.randint(3, 50),
                "click_through_rate": round(ctr + random.uniform(-0.03, 0.03), 3),
                "session_id":         str(uuid.uuid4()),
            })

    # Low-CTR queries
    for query, daily_freq, ctr in LOW_CTR_QUERIES:
        count = max(1, daily_freq // 15)
        for _ in range(count):
            docs.append({
                "query_term":         query,
                "timestamp":          random_ts(),
                "results_count":      random.randint(1, 10),
                "click_through_rate": round(random.uniform(0.005, 0.04), 3),
                "session_id":         str(uuid.uuid4()),
            })

    # Extra random noise
    extra_queries = [
        "shoes", "clothes", "electronics", "nike shoes", "adidas running",
        "earbuds", "watch", "bag", "pants", "shorts", "tshirt",
        "hoodie sale", "winter jacket", "summer clothes",
    ]
    for _ in range(80):
        query = random.choice(extra_queries)
        docs.append({
            "query_term":         query,
            "timestamp":          random_ts(),
            "results_count":      random.randint(1, 30),
            "click_through_rate": round(random.uniform(0.05, 0.35), 3),
            "session_id":         str(uuid.uuid4()),
        })

    random.shuffle(docs)

    actions = [{"_index": "search-logs", "_source": d} for d in docs]
    helpers.bulk(es, actions)
    es.indices.refresh(index="search-logs")
    return len(docs)


def main():
    parser = argparse.ArgumentParser(description="Seed demo data into Elasticsearch.")
    parser.add_argument("--url",     default=None, help="Elasticsearch URL")
    parser.add_argument("--api-key", default=None, help="Elasticsearch API key")
    args = parser.parse_args()

    es_url     = args.url     or os.environ.get("ES_URL",     "http://localhost:9200")
    es_api_key = args.api_key or os.environ.get("ES_API_KEY", "")

    print(f"\nConnecting to Elasticsearch at {es_url} ...")
    es = get_client(es_url, es_api_key)

    try:
        info = es.info()
        print(f"  Connected! Cluster: {info['cluster_name']}  Version: {info['version']['number']}")
    except Exception as exc:
        print(f"  ERROR: Could not connect — {exc}")
        sys.exit(1)

    print("\nSeeding products index ...")
    create_products_index(es)
    seed_products(es)

    print("\nSeeding search-logs index ...")
    create_search_logs_index(es)
    total_logs = seed_search_logs(es)

    print(f"\nDone!")
    print(f"  products:    {len(PRODUCTS)} documents")
    print(f"  search-logs: {total_logs} documents")
    print(f"\nZero-result queries seeded (top 5):")
    for q, f in ZERO_RESULT_QUERIES[:5]:
        print(f"  '{q}': ~{f} searches/month")
    print("\nRun the SearchSaver agent to find and fix them!")


if __name__ == "__main__":
    main()
