# Capacity health report

- Generated: 2026-12-04 13:43:59 +08:00  (UTC: 2026-12-04 05:43:59)
- Overall: **PASS** 🟢

> ks-aw-01 runs the strictest thresholds on purpose: it is the sole consolidation host
> for all production services. Its 128 GB RAM meets the planned floor; these thresholds
> preserve early warning for whole-host pressure rather than compensating for a spec gap.

| host | verdict | mem used | disk | swap | PSI mem some/full | containers |
|---|---|---|---|---|---|---|
| ks-aw-01 | 🟢 | 14.4% of 125.8G | 35% of 935.7G | 12.7% | 0 / 0 | 62/63 |

## ks-aw-01 (145.239.195.47) 🟢
- Memory: 14.4% used (18.2G of 125.8G), swap 12.7%
- PSI memory avg60: some 0%, full 0%  | io some 0%
- OOM kills: vmstat(since boot) 0, journal 24h 0 / 7d 0
- Disk /: 35% (302.3G of 935.7G), inodes 9%
- Docker reclaimable: Images=58.14GB (53%),Containers=12.29kB (0%),Local Volumes=248.4MB (0%),Build Cache=20.08GB
- Containers: 62 running / 63 total, unhealthy 0
- Restart counts: supabase-auth(1) trigger-supervisor(1)
- Top memory: buildx_buildkit_trigger0=5.448GiB soulful-db=1.869GiB postiz=1.587GiB cognitive-os-api=1.131GiB trigger-webapp=970.7MiB trigger-clickhouse=938.5MiB
- CPU: 32 cores, load1 5.82 (0.18 per core), PSI cpu some 7.78%, up 8d
- Disk trend: 36.35 GiB/day since last run -- reaches the 60% warn line in about 6 days at this rate

