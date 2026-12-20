# eBPF + XDP tutorial: example programs

All the code from the blog post, one folder per stage, in the order the post
introduces it. Each folder is self-contained, so you can build and run any
stage without the others.

## Requirements

**Operating system:** Linux, x86-64 or arm64. These examples will not run on
macOS or Windows. WSL2 works only if its kernel has BPF enabled; a Linux VM
is the safer choice.

**Kernel:** 5.9 or newer. `bpf_link_create()` for XDP (stages 04-08) needs
5.9. A current distribution kernel (5.15, 6.x) has everything else, including
`CONFIG_BPF_SYSCALL`, `CONFIG_DEBUG_INFO_BTF`, tracepoints and uprobes.

**Privileges:** root. Loading programs needs `CAP_BPF` and `CAP_NET_ADMIN`
(plus `CAP_PERFMON` for tracing), which in practice means `sudo`.

**Toolchain:**

| Tool | Version | Used for |
|---|---|---|
| clang / LLVM | recent (tested with 23) | compiling eBPF C (`-target bpf`) and C++20 userspace programs |
| libbpf + headers | 1.0+ (tested with 1.7) | `bpf/bpf_helpers.h`, `bpf/libbpf.h`, `-lbpf` |
| bpftool | 7.1+ (tested with 7.7) | stages 01-02 and 10. `autoattach` (stage 10) was added in 7.1 |
| llvm-nm, llvm-objdump, llvm-readelf | any | inspecting compiled objects and checking the uprobe symbol |
| make | any | optional, builds everything in one go |
| python3, curl, netcat | any | only for generating test traffic in stage 06 |

**Filesystems:** `bpffs` mounted at `/sys/fs/bpf` and `tracefs` at
`/sys/kernel/tracing`. Most distributions mount both. If `/sys/fs/bpf` is
empty or missing, run `sudo mount -t bpf bpf /sys/fs/bpf`.

### Installing the packages

Debian / Ubuntu:

```sh
sudo apt install clang llvm libbpf-dev linux-libc-dev make
sudo apt install bpftool                                  # Debian
sudo apt install linux-tools-common linux-tools-generic   # Ubuntu
```

Fedora:

```sh
sudo dnf install clang llvm libbpf-devel bpftool make
```

Then check everything at once:

```sh
make check
```

### Debian/Ubuntu gotcha: `asm/types.h not found`

On Debian and Ubuntu, `clang -target bpf` cannot find `<asm/types.h>`, and
the build stops with:

    fatal error: 'asm/types.h' file not found

The header exists, but in a per-architecture directory clang does not search
when cross-compiling. Add it to the include path:

```sh
clang -O2 -g -target bpf -I/usr/include/$(uname -m)-linux-gnu -c main.bpf.c -o main.bpf.o
```

The `Makefile` already does this. It is harmless on other distributions.

## Building

```sh
make          # everything: eBPF objects, monitors, filter, demo
make clean
```

The run instructions below assume you have run `make` once from the top level.

Or build one stage by hand:

```sh
cd 06-protocol-counters
clang -O2 -g -target bpf -I/usr/include/$(uname -m)-linux-gnu -c main.bpf.c -o main.bpf.o
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
```

## The stages

| Folder | Blog section | What it is |
|---|---|---|
| `01-first-program` | First eBPF program | Minimal XDP program that returns `XDP_PASS` |
| `02-packet-counter` | Using maps | Counts packets in an array map |
| `03-userspace-monitor` | Writing a userspace program | Reads the pinned map and prints packets/sec |
| `04-libbpf-loader` | The `bpf()` syscall | The userspace program now loads and attaches the eBPF program itself |
| `05-ethernet-check` | Inspecting packets | Bounds check plus EtherType check (IPv4 only) |
| `06-protocol-counters` | Maintaining multiple counters | Per-protocol counters (TCP, UDP, ICMP) |
| `07-drop-icmp` | Filtering packets | Hard-coded `XDP_DROP` for ICMP |
| `08-runtime-config` | Configuring our packet filter at runtime | `blocked` map and the `filter` CLI |
| `09-tracepoint` | Tracing system calls using tracepoints | Counts one process's `openat()` attempts in a map |
| `10-uprobe` | Tracing userspace functions using uprobes | Logs every call to `add()` |

`main.bpf.o` is always the compiled form of the `main.bpf.c` next to it.

## Running each stage

### 01 and 02: load with bpftool

```sh
cd 01-first-program
dd if=/dev/zero of=packet.bin bs=64 count=1
sudo bpftool prog load main.bpf.o /sys/fs/bpf/monitor
sudo bpftool prog show pinned /sys/fs/bpf/monitor
sudo bpftool prog run pinned /sys/fs/bpf/monitor data_in packet.bin   # Return value: 2
sudo rm /sys/fs/bpf/monitor
```

Stage 02 is the same, with the map pinned too:

```sh
cd 02-packet-counter
sudo mkdir -p /sys/fs/bpf/monitor_maps
sudo bpftool prog load main.bpf.o /sys/fs/bpf/monitor pinmaps /sys/fs/bpf/monitor_maps
sudo bpftool prog run pinned /sys/fs/bpf/monitor data_in packet.bin repeat 10
sudo bpftool map dump pinned /sys/fs/bpf/monitor_maps/packet_count
```

To count real traffic, attach it to loopback:

```sh
sudo bpftool net attach xdpgeneric pinned /sys/fs/bpf/monitor dev lo
ping -c 10 127.0.0.1
sudo bpftool net detach xdpgeneric dev lo
```

### 03: userspace monitor (needs 02 attached and pinned)

```sh
cd 03-userspace-monitor
sudo ./monitor
```

When finished, detach and remove the pins from stage 02 before moving on:

```sh
sudo bpftool net detach xdpgeneric dev lo
sudo rm /sys/fs/bpf/monitor
sudo rm /sys/fs/bpf/monitor_maps/packet_count
sudo rmdir /sys/fs/bpf/monitor_maps
```

### 04, 05, 06, 07: the self-loading monitor

From here on `monitor` loads and attaches the eBPF program itself, so there is
nothing to pin. **Run it from inside the stage folder**, because it opens
`main.bpf.o` by relative path.

```sh
cd 06-protocol-counters
sudo ./monitor
```

In another terminal:

```sh
ping -4 -i 0.2 127.0.0.1                                 # ICMP
python3 -m http.server 8000 --bind 127.0.0.1 &           # TCP
curl http://127.0.0.1:8000
nc -u -l 9000 &                                          # UDP
echo "Hello" | nc -u -w 1 127.0.0.1 9000
```

Press `Ctrl+C` to stop. The kernel closes the link and detaches the program.

Stage 05 prints a single IPv4 counter. Stage 07 drops ICMP, so `ping` gets no
replies while `curl` still works.

### 08: runtime configuration

The monitor pins the `blocked` map at `/sys/fs/bpf/blocked` when it loads.

```sh
cd 08-runtime-config
sudo ./monitor
```

In another terminal:

```sh
ping 127.0.0.1 &

sudo ./filter block icmp   # replies stop
sudo ./filter allow icmp   # replies resume
```

Starting a fresh monitor removes the previous pin and pins its own map. You can
also remove the pin manually with `sudo rm /sys/fs/bpf/blocked`.

### 09: tracepoint

The monitor loads the tracepoint program and counts `openat()` attempts by
the PID you pass to it:

```sh
cd 09-tracepoint
python3 -c 'import time
while True:
    open("/etc/hostname").close()
    time.sleep(0.2)' &
pid=$!
sudo ./monitor "$pid"
kill "$pid"
```

The counter records syscall entries, not successful opens. It uses the
`sys_enter_openat` tracepoint, so direct `open`, `creat` and `openat2` calls
are not included.

### 10: uprobe

The probe path is hard-coded to `/tmp/demo`, so copy the binary there:

```sh
cd 10-uprobe
cp demo /tmp/demo
sudo bpftool prog load uprobe.bpf.o /sys/fs/bpf/add_trace autoattach
sudo cat /sys/kernel/tracing/trace_pipe       # then run: /tmp/demo
sudo rm /sys/fs/bpf/add_trace
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `asm/types.h: No such file or directory` | See the Debian/Ubuntu note above |
| `Operation not permitted` | Run with `sudo` |
| `Failed to open BPF object` | Run `./monitor` from the folder that contains `main.bpf.o` |
| `Failed to attach XDP program` | Another XDP program is already on `lo`: `sudo bpftool net show dev lo` |
| Program rejected at load time | Read the verifier log libbpf prints just before the error |
| Nothing appears in `trace_pipe` | Check tracefs is mounted and that you ran the traced command after loading |
| `bpf_obj_get: No such file or directory` | The map is not pinned yet or was removed |

## Testing status

Every file in this repository compiles cleanly (clang 23.1.6, libbpf 1.7.0,
bpftool 7.7.0, Fedora 45, x86-64, using the `Makefile`). The programs were
written to match the blog post and are meant to be tried on a real machine; BPF
loading was not available in the environment used to assemble this archive.
