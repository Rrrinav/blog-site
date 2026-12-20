# eBPF basics and programming

When you read a file on Linux, you issue a `read` syscall and the kernel returns the data. Opening a network socket works the same way: execution enters the kernel, which performs the operation and returns the result to the userspace.

But what if you want the kernel to do something more specific? For example, count the number of network packets of a specific type, or inspect every incoming packet and decide whether to drop it.

You could modify the kernel source or write a kernel module, but both run with full kernel privileges, so one mistake can crash the whole system. For such small but specific use cases **eBPF** offers a safer alternative.

> *In a syscall, userspace requests an operation and the kernel decides how to perform it. With eBPF, we define the work and attach it to a hook; the kernel invokes our program when that hook is reached.*

By the end of this article, we'll have a packet filter running on the loopback interface. We'll start by counting packets, then write a small command-line tool to change the rules while the filter is running. With `ping` running in one terminal, we'll type `sudo ./filter block icmp` in another and watch the replies stop. We'll bring them back with `sudo ./filter allow icmp`, all without recompiling or reloading the eBPF program.

All the code in this repo can be found [here](https://github.com/Rrrinav/blog-site/tree/master/codes/eBPF-basics).

```ai-instruction-html-begin requirements
Collapse the requirements under the summary "Requirements".
```

**Setup:** Linux 5.9+ with bpf support and `bpffs` mounted at `/sys/fs/bpf`; clang/clang++, libbpf 1.0+ (`libbpf-dev`), bpftool 7.1+ (for `autoattach`), Linux headers (`linux-libc-dev`), LLVM tools, and basic networking tools: ping, curl, Python 3, netcat.

**Expected knowledge:** Basic C and C++, pointers and memory layout, compiling programs, Linux command line, basic networking.

**Taught in this article:** BPF maps, hooks, byte order, Ethernet and IPv4 packet access, verifier checks, libbpf loading and attachment.

```ai-instruction-html-end
```

---

## History of eBPF

**eBPF** (originally "extended Berkeley Packet Filter"; the name is now used as a proper noun rather than an acronym) is a Linux kernel technology for running sandboxed programs in a privileged context, such as the kernel or a network driver. It extends kernel behaviour without requiring changes to kernel source code or loading a kernel module. [eBPF Docs](https://docs.ebpf.io/)

### The original packet filters

In 1987, Jeffrey Mogul, Richard Rashid and Michael Accetta published [The Packet Filter: An Efficient Mechanism for User-level Network Code](https://research.google/pubs/the-packet-filter-an-efficient-mechanism-for-user-level-network-code), which let userspace applications give the kernel packet filters to evaluate.

In 1993, Steven McCanne and Van Jacobson at Lawrence Berkeley Laboratory presented [The BSD Packet Filter: A New Architecture for User-level Packet Capture](https://www.usenix.org/conference/usenix-winter-1993-conference/bsd-packet-filter-new-architecture-user-level-packet) at the Winter USENIX Conference. This architecture became known as the **Berkeley Packet Filter**, or **BPF**. Its register-based filter machine was substantially faster than the earlier stack-based 1987 filter, which drove its adoption.

**Classic BPF** is still used by tools such as `tcpdump` and by `seccomp` for syscall filtering. libpcap compiles an expression like `tcp port 80` into a small bytecode program. The kernel runs it against every packet and copies only the matches to the capturing process. Running user-supplied code in the kernel was made safe by strict rules:

- Programs could only read packet data, never modify it.
- Jumps were forward-only, so there were no loops and every program terminated.
- The kernel validated each program before accepting it.
- There were no function calls or arbitrary memory access.

### eBPF

In December 2013, Alexei Starovoitov posted the RFC [Tracing filters with BPF](https://lwn.net/Articles/575444/) to the Linux kernel mailing list. The extended BPF interpreter was merged in Linux 3.15, and the `bpf()` syscall for loading programs and creating maps followed in Linux 3.18. eBPF generalised BPF into a richer VM with 64-bit registers, maps, helper calls and a more sophisticated verifier, making it useful far beyond packet filtering—in networking, tracing and observability.

The eBPF VM provides eleven 64-bit registers:

| Register | Purpose |
|---|---|
| `R0` | Function return value and program result |
| `R1`–`R5` | Function arguments |
| `R6`–`R9` | Registers preserved across function calls |
| `R10` | Read-only frame pointer |

It also provides a 512-byte stack. You rarely need to think about any of this, because compilers can turn C code directly into eBPF bytecode.

---

## eBPF concepts

### Hooks

eBPF programs are *event-driven*. They run when the kernel or an application passes a certain **hook** point, such as a system call, a function entry or exit, a kernel tracepoint, or a network event.

### Helper functions

Once compiled, how does a program get data from the kernel, like the current process ID? Through **helper functions**, which are kernel-exposed functions that BPF programs can call. Which helpers are available depends on the program type.

```c
__u64 id  = bpf_get_current_pid_tgid();
__u32 pid = id >> 32;   // upper 32 bits: thread group ID (the "PID" in userspace)
                        // lower 32 bits: thread ID
```

There are many more, documented at [docs.ebpf.io](https://docs.ebpf.io/linux/helper-function/).

### eBPF maps

Suppose we want to count events for one process:

```c
int count = 0;

if (pid == target_pid) {
    count++;
}
```

This doesn't work. `count` is a local variable, reinitialised to zero on every invocation, so its state is lost when the program ends. **[eBPF maps](https://docs.ebpf.io/linux/concepts/maps/)** solve this. They persist data between invocations and let eBPF programs share it with each other and with userspace. Maps come in several [types](https://docs.ebpf.io/linux/map-type/), each behaving like a different data structure.

### The verifier

Before a program runs, the kernel's **verifier** checks that it terminates, doesn't access invalid memory and only calls permitted helpers. Programs that fail are rejected. On a JIT-enabled system, verified programs can then be JIT-compiled to native machine code. The verifier provides this safety guarantee; JIT compilation is a performance feature, not what makes eBPF safe.

---

## Big picture

```ai-insert-canvas
Where eBPF sits

next, previous, restart = buttons(3);

boxes(["eBPF program", "Userspace program", "Kernel Hook", "eBPF Maps"]);

Layout {
    Userspace {
        [Userspace program]
    }

    horizontal_dashed_boundary();

    Kernel Space {
        [Kernel Hook]    [eBPF program]    [eBPF Maps]
    }
}

Flow Diagram {
    [Userspace program] -> [eBPF program]    : "Load"
    [Userspace program] -> [eBPF Maps]       : "Create / Write"
    [eBPF Maps]         -> [Userspace program] : "Read"

    [Kernel Hook]       -- [eBPF program]    : "Attach"

    [eBPF program]      -> [eBPF Maps]       : "Write"
    [eBPF Maps]         -> [eBPF program]    : "Read"
}

c = next.timeline;

c: 0 {
    show_all_boxes
    dim_all_connections

    description(
        "There are four things we are interested in.
         Our userspace program, the eBPF program,
         a kernel hook and eBPF maps."
    );
}

c: 1 {
    highlight([Userspace program], [eBPF Maps]);

    animate(
        [Userspace program] -> [eBPF Maps],
        label = "Create"
    );

    description(
        "Our userspace program asks the kernel to
         create the maps required by our eBPF program."
    );
}

c: 2 {
    highlight([Userspace program], [eBPF program]);

    animate(
        [Userspace program] -> [eBPF program],
        label = "Load"
    );

    description(
        "Our userspace program submits the compiled
         eBPF bytecode to the kernel. The kernel verifies
         the program before allowing it to execute."
    );
}

c: 3 {
    highlight([Userspace program], [Kernel Hook], [eBPF program]);

    connect(
        [Kernel Hook] -- [eBPF program],
        label = "Attached"
    );

    description(
        "Our userspace program attaches the loaded
         eBPF program to a kernel hook. This determines
         when our program will execute."
    );
}

c: 4 {
    dim([Userspace program], [eBPF Maps]);

    highlight([Kernel Hook], [eBPF program]);

    animate(
        [Kernel Hook] -> [eBPF program],
        label = "Invoke",
        repeat = 3
    );

    description(
        "Whenever the corresponding event occurs,
         the kernel invokes our eBPF program.

         Notice how our userspace program is no
         longer involved in this process."
    );
}

c: 5 {
    highlight([eBPF program], [eBPF Maps]);

    animate(
        [eBPF program] -> [eBPF Maps],
        label = "Write"
    );

    description(
        "During execution, our eBPF program can
         store information in a map. This information
         remains available after the program returns."
    );
}

c: 6 {
    highlight([eBPF program], [eBPF Maps]);

    animate(
        [eBPF Maps] -> [eBPF program],
        label = "Read"
    );

    description(
        "On subsequent invocations, our eBPF program
         can retrieve the information stored in
         the map."
    );
}

c: 7 {
    highlight([Userspace program], [eBPF Maps]);

    animate(
        [eBPF Maps] -> [Userspace program],
        label = "Read"
    );

    description(
        "Our userspace program can also read from
         the same map. This allows it to retrieve
         information collected inside the kernel."
    );
}

c: 8 {
    highlight([Userspace program], [eBPF Maps]);

    animate(
        [Userspace program] -> [eBPF Maps],
        label = "Write"
    );

    description(
        "Communication works in both directions.
         Our userspace program can update a map
         to provide new information or configuration
         to the eBPF program."
    );
}

c: 9 {
    highlight_all_boxes();
    show_all_connections();

    description(
        "Putting everything together, userspace
         manages the eBPF program, the kernel
         executes it, and maps allow both sides
         to exchange information and maintain state."
    );
}

previous = c.previous();
restart  = c.goto(0);

Animation Rules {
    Keep all boxes at fixed positions throughout the timeline.
    Keep inactive connections visible at low opacity.
    Highlight only the connections relevant to the current step.
    Animate small dots travelling along active connections.
    Preserve the attachment connection after step 3.
    Display descriptions below the diagram.
    Do not automatically advance between steps.
    Do not introduce additional boxes or components.
}
```

---

## eBPF programming

### First eBPF program

Enough theory. Let's start with the smallest possible XDP program: one that returns `XDP_PASS`. That lets us focus on the XDP hook and the load/run cycle before adding state or userspace code.

A complete packet counter needs four pieces:

- A **hook** that executes our program whenever a packet arrives.
- An **eBPF program** that increments a counter.
- A **map** that stores the counter.
- A **userspace program** that reads the counter.

We'll add the map, counter and userspace reader in the next section. First, let's see where XDP runs and write a program that only passes packets.

#### XDP

When a network interface receives a packet, the packet goes through several stages of processing before it reaches a userspace application. We are interested in inspecting the packet as early as possible. For this purpose, Linux provides us with a hook called **[XDP (eXpress Data Path)](https://docs.cilium.io/en/stable/reference-guides/bpf/progtypes/#xdp)**.

In *native XDP mode*, our program executes inside the network driver, even before the kernel allocates an [sk_buff](https://docs.kernel.org/networking/skbuff.html) (a data structure Linux uses to represent network packets).

```ai-insert-canvas
Where XDP sits

Diagram {
    [Network Interface] → [Network Driver (XDP Hook)] —— [eBPF Program]

    [XDP Hook] ↓ [sk_buff allocation] → [Networking Stack] → [Userspace Application]
}
```

An XDP program returns an integer that tells the kernel what to do with the packet.

| Return value | Numerical value | Action |
|---|---:|---|
| `XDP_ABORTED` | 0 | Report an exceptional failure and discard the packet |
| `XDP_DROP` | 1 | Discard the packet |
| `XDP_PASS` | 2 | Continue normal packet processing |
| `XDP_TX` | 3 | Transmit the packet through the same interface |
| `XDP_REDIRECT` | 4 | Redirect the packet to another destination |

#### Writing the program

Create the file `main.bpf.c` (`.bpf.c` is a naming convention for BPF source files).

```c
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

SEC("xdp")
int handle_packet(struct xdp_md *ctx)
{
    return XDP_PASS;
}

char _license[] SEC("license") = "GPL";
```

##### Headers

```c
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
```

- `linux/bpf.h` contains definitions for the BPF interface exposed by Linux. This includes structures, constants, program types, map types and XDP return values.
- `bpf/bpf_helpers.h` provides declarations for BPF helper functions and several useful macros.

##### `SEC("xdp")`

Provided in `bpf/bpf_helpers.h`, this creates a section in *[ELF](https://en.wikipedia.org/wiki/Executable_and_Linkable_Format)* and puts the code in that section. When libbpf opens this object file, it uses the section name to determine the program type. See [The Linux Kernel documentation](https://docs.kernel.org/bpf/libbpf/program_types.html).

```c
// A simplified implementation
#define SEC(name) __attribute__((section(name), used))
```

*This establishes that our program is an XDP program.*

##### Callback

```c
int handle_packet(struct xdp_md *ctx)
{
    return XDP_PASS;
}
```

This is the function that the kernel will call upon receiving a packet. For different types of programs, the function argument is different. For `XDP` programs, it is `struct xdp_md`.

```c
struct xdp_md {
    __u32 data;
    __u32 data_end;
    __u32 data_meta;
    __u32 ingress_ifindex;
    __u32 rx_queue_index;
    __u32 egress_ifindex;
};
```

We're particularly interested in two fields.

- `data` — The beginning of the directly accessible packet data.
- `data_end` — The end of the directly accessible packet data.

##### The licence

```c
char _license[] SEC("license") = "GPL";
```

Just like our function, we're placing this variable inside a specific ELF section. The loader uses this information to communicate the program's licence to the kernel. Certain BPF helper functions are only available to programs with a GPL-compatible licence.

---

#### Compiling and running

We'll use [bpftool](https://bpftool.dev/) for this bit. It is a command-line tool to inspect and manage BPF objects. [bpftool documentation](https://github.com/libbpf/bpftool/tree/main/docs).

We'll compile the program, load it into the kernel, inspect it, run it against a dummy packet and remove it. Each step below includes the command and what it does.

##### 1. Compilation

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
```

Most of these flags are familiar from compiling C programs.

| Flag | Purpose |
|---|---|
| `-O2` | Enable compiler optimisations |
| `-g` | Generate debugging information |
| `-target bpf` | Generate instructions for the BPF virtual machine |
| `-c` | Compile without linking |
| `-o` | Specify the output file |

###### Inspecting the generated file

Let's inspect it:

```bash
file main.bpf.o
```

The output looks something like this:

```text
ELF 64-bit LSB relocatable, eBPF, version 1 (SYSV)
```

We've generated an ELF object file. The `SEC(...)` attributes we used earlier placed our code and licence in named sections. Let's see where they ended up.

```bash
llvm-readelf -S main.bpf.o
```

The output includes the following sections.

| Section | Contents |
|---|---|
| `xdp` | Instructions belonging to our XDP program |
| `license` | Our licence string |
| `.BTF` | BPF Type Format information |
| `.BTF.ext` | Additional information, including function and line information |
| `.symtab` | Symbol table |

We can even inspect the contents of individual sections:

```bash
llvm-readelf -p license main.bpf.o
```

However, what we're really interested in is the contents of the `xdp` section:

```bash
llvm-objdump -d main.bpf.o
```

The relevant instructions look like this:

```asm
0000000000000000 <handle_packet>:
    0: b7 00 00 00 02 00 00 00    r0 = 2
    1: 95 00 00 00 00 00 00 00    exit
```

> [!NOTE]
> *If it says w0, it means lower 32 bits of r0 (64 bit)*

Of the eleven registers, `R0` stores the return value of our eBPF program. `XDP_PASS` has the numerical value `2`.

Therefore, our entire program boils down to two instructions.

```asm
r0 = 2
exit
```

Each instruction occupies 8 bytes, so the program is 16 bytes long. We'll encounter this size again shortly.

##### 2. Loading the program

```bash
sudo bpftool prog load main.bpf.o /sys/fs/bpf/monitor
```

We haven't discussed the program that loads our eBPF program yet. **Where is our userspace program?** So far, we've only written the eBPF program.

Here, `bpftool` is acting as our userspace application. It uses a library called [libbpf](https://docs.kernel.org/bpf/libbpf/index.html) to handle much of the work.

**Let's trace what happens during loading and execution.**

---

###### Opening the object file

`libbpf` opens our ELF object file and examines its sections, it identifies:

- The instructions belonging to our program.
- The type of our program.
- Its licence.
- Any map definitions.
- Type and relocation information.

In our case, the `xdp` section tells libbpf that we're dealing with an XDP program.

###### The `bpf()` system call

After preparing, libbpf loads the program using syscall [`bpf()`](https://man7.org/linux/man-pages/man2/bpf.2.html).

```c
int bpf(int cmd, union bpf_attr *attr, unsigned int size);
```

- `cmd`: argument specifies what operation we want the kernel to perform.
    For example:

    | Command | Operation |
    |---|---|
    | `BPF_MAP_CREATE` | Create a map |
    | `BPF_MAP_LOOKUP_ELEM` | Retrieve an element from a map |
    | `BPF_MAP_UPDATE_ELEM` | Update an element in a map |
    | `BPF_PROG_LOAD` | Load a BPF program |
    | `BPF_OBJ_PIN` | Pin a BPF object |
    | `BPF_OBJ_GET` | Obtain a file descriptor for a pinned object |
    | `BPF_PROG_RUN` | Execute a supported BPF program against test data |

- `attr`: argument contains the information required to perform the requested operation. Like the instruction count, where they are, etc.

A simplified version of the operation looks like this.

```c
union bpf_attr attr = {
    .prog_type = BPF_PROG_TYPE_XDP,
    .insn_cnt = 2,
    .insns = (__u64)(uintptr_t)instructions,
    .license = (__u64)(uintptr_t)"GPL",
};

int fd = syscall(
    SYS_bpf,
    BPF_PROG_LOAD,
    &attr,
    sizeof(attr)
);
```

> [!NOTE]
> ELF has already been understood/parsed, we are only passing instructions to the kernel for now.

###### Verification and JIT compilation

Once the kernel receives our instructions, it passes them through the **verifier**. Our program is relatively easy to verify because it doesn't access packet memory, call any helper functions or perform any complicated control flow

```asm
r0 = 2
exit
```

On a JIT-enabled system, the verified instructions are then translated into native machine instructions that our CPU can execute directly.

If everything succeeds, the `BPF_PROG_LOAD` operation returns a file descriptor referring to the loaded program.

###### Pinning

```bash
sudo bpftool prog load main.bpf.o /sys/fs/bpf/monitor
```

eBPF programs are *reference-counted*. In our case, if `bpftool` exits without leaving another reference to the program, the kernel unloads it. Therefore, we **pin** it.

**What is `/sys/fs/bpf/monitor`?**

1. `/sys/fs/bpf` is the usual mount point for the BPF filesystem, called [`bpffs`](https://docs.ebpf.io/linux/concepts/pinning/). We can use this filesystem to associate a filename with an eBPF object (**pinning**).
    We use the `BPF_OBJ_PIN` command of the `bpf()` syscall for this. Pinning creates an additional reference to the object.

    > [!NOTE]
    > The path holds a reference to the object. Removing the pin releases that reference.

2. `monitor`: Just a file-name we gave to it within that filesystem.

##### 3. Inspecting the program

```bash
sudo bpftool prog show pinned /sys/fs/bpf/monitor
```

The output:

```text
199: xdp  name handle_packet  tag d4f8542f2b42fac5  gpl
        loaded_at <time>  uid ..
        xlated 16B  jited 28B  memlock 4096B
        btf_id 239
```

| Field | Meaning |
|---|---|
| `199` | Program ID assigned by the kernel |
| `xdp` | Program type |
| `handle_packet` | Program name |
| `tag` | Hash derived from the BPF instructions |
| `gpl` | GPL-compatible licence |
| `loaded_at` | Time at which the program was loaded |
| `uid` | User ID associated with loading the program |
| `xlated 16B` | Size of the translated BPF instructions |
| `jited 28B` | Size of the JIT-generated native instructions |
| `memlock 4096B` | Memory accounting reported for the program |
| `btf_id 239` | ID of the associated BTF object |

*The 16 bytes we calculated earlier appear here:*

```text
xlated 16B
```

However, the JITed instructions occupy 28 bytes: the JIT wraps the translated instructions in an architecture-specific prologue and epilogue (for example, stack setup and tail-call bookkeeping). We can inspect both representations ourselves.

- BPF instructions:

    ```bash
    sudo bpftool prog dump xlated pinned /sys/fs/bpf/monitor
    ```

- Instructions generated by the JIT compiler:

    ```bash
    sudo bpftool prog dump jited pinned /sys/fs/bpf/monitor
    ```

##### 4. Running the program

The program is now loaded and verified. On my system, the kernel also JIT-compiled it. However, we haven't attached it to a network interface yet.

Create a dummy packet:

```bash
dd if=/dev/zero of=packet.bin bs=64 count=1
```

Then run the program against it:

```bash
sudo bpftool prog run pinned /sys/fs/bpf/monitor data_in packet.bin
```

The output includes:

```text
Return value: 2, duration: ...ns
```

Linux provides a mechanism for testing certain types of BPF programs against test data supplied by userspace (done using`BPF_PROG_RUN` command). In the case of an XDP program, the kernel prepares a suitable execution context using the supplied packet data and invokes our program. The return value of `2` is `XDP_PASS`.

```c
int handle_packet(struct xdp_md *ctx)
{
    return XDP_PASS;
}
```

##### 5. Removing the program

> [!TIP]
> If you already removed the pin, skip this command.

```bash
sudo rm /sys/fs/bpf/monitor
```

This command removes the pin we created earlier. Once unpinned, the kernel reclaims the program when its reference count reaches zero.

---

### Using maps for eBPF programming

Our first program always returns `XDP_PASS`. It doesn't inspect packets or remember anything. Let's give it a counter.

**Goal: Counting the number of packets received by the network interface**

Run it first, then we'll examine how it works.

**Program:**

```c
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 1);
    __type(key, __u32);
    __type(value, __u64);
} packet_count SEC(".maps");

SEC("xdp")
int handle_packet(struct xdp_md *ctx)
{
    __u32 key = 0;

    __u64 *count = bpf_map_lookup_elem(&packet_count, &key);

    if (count)
        __sync_fetch_and_add(count, 1);

    return XDP_PASS;
}

char _license[] SEC("license") = "GPL";
```

1. Compile:

    ```bash
    clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
    ```

2. Load and pin the program:

    ```bash
    sudo mkdir -p /sys/fs/bpf/monitor_maps
    sudo bpftool prog load main.bpf.o /sys/fs/bpf/monitor pinmaps /sys/fs/bpf/monitor_maps
    ```

    `pinmaps` pins each map under the specified directory.

3. Inspect the map:

    ```bash
    sudo bpftool map dump pinned /sys/fs/bpf/monitor_maps/packet_count
    ```

4. Run the program 10 times:

    ```bash
    sudo bpftool prog run pinned /sys/fs/bpf/monitor data_in packet.bin repeat 10
    ```

    Check the map again.

    ```bash
    sudo bpftool map dump pinned /sys/fs/bpf/monitor_maps/packet_count
    ```

    **Expected map contents**

    ```text
    [{
        "key": 0,
        "value": 10
    }]
    ```

    We get a count of **10**.

#### Understanding the program

Run the program 10 more times and check the map again. `value` is now **20**. Boom, *the data persisted between invocations*. Let's look at how the map is declared.

##### Declaring a Map

```c
struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 1);
    __type(key, __u32);
    __type(value, __u64);
} packet_count SEC(".maps");
```

We are declaring a map of type `BPF_MAP_TYPE_ARRAY`. As the name suggests, it behaves much like an array in C.

| Property | Description |
|---|---|
| `type` | Type of map |
| `max_entries` | Maximum number of elements |
| `key` | Data type of the index |
| `value` | Data type of each element |

All elements of an array map are allocated and initialised to zero when the map is created. [The Linux Kernel documentation](https://docs.kernel.org/bpf/map_array.html)

To be fair, all we need is a single 64-bit counter: `__u64 packet_count[1] = {0}`. So, why does declaring it require this structure?

A global `__u64 packet_count;` is also a legitimate alternative: libbpf places global variables in maps (for example, `.bss`) and creates those maps automatically. [libbpf uses maps for global data](https://docs.ebpf.io/linux/map-type/BPF_MAP_TYPE_ARRAY/). We declare `packet_count` explicitly because we want a stable map name that userspace or another process can pin and open, and because we want to choose the map type, key, value and size directly. How do we tell libbpf what kind of map to create, how many entries it should have and what types to use for the key and value?

We do that using these unfamiliar parts, `__uint(...)` and `__type(...)`. Let's look at their definitions in `bpf_helpers.h`.

```c
#define __uint(name, val) int (*name)[val]
#define __type(name, val) typeof(val) *name
```

This expands our struct to:

```c
struct {
    int (*type)[BPF_MAP_TYPE_ARRAY];
    int (*max_entries)[1];
    __u32 *key;
    __u64 *value;
} packet_count SEC(".maps");
```

The struct's fields are now typed pointers. *How does that help?*

*BTF-style map declarations* preserve type information. Since pointers in C are typed, the compiler has enough information to describe the types they point to. When we compile with `-g`, clang writes that information into the `.BTF` section. For instance, `__u64 *value` tells libbpf that our map stores unsigned 64-bit integers. But what about `int (*max_entries)[1]`? Unlike the value of an integer, the length of an array is part of its **type** as well. libbpf exploits this property to encode integer constants into type information.

The full path from this C declaration to map storage is:

```text
C declaration in SEC(".maps")
        ↓
compiler emits BTF type information (with -g)
        ↓
libbpf reads the BTF and interprets the map definition
        ↓
libbpf requests map creation with BPF_MAP_CREATE
        ↓
kernel allocates and initialises map storage
```

Since we're declaring a pointer to an array, increasing `max_entries` to a million wouldn't increase the size of our C struct. That reduces the source-level declaration size, not the kernel allocation: when libbpf encounters this structure in the `.maps` section, it retrieves these properties from BTF and asks the kernel to create the corresponding map using `BPF_MAP_CREATE`. The kernel then allocates and initialises the elements of our array map. Array maps preallocate their elements at creation time, so updating an existing element in this map does not allocate a new one. Other BPF map types can allocate entries on update (for example hash maps) and have different update and existence rules.

##### Accessing the map

```c
__u32 key = 0;

__u64 *count = bpf_map_lookup_elem(&packet_count, &key);
```

Our array contains only one element, so we use index `0`. [`bpf_map_lookup_elem()`](https://docs.ebpf.io/linux/helper-function/bpf_map_lookup_elem/) is a helper function that returns a pointer to the corresponding map value. This is a pointer to the actual value stored in the map. Any changes we make through this pointer are reflected in the map itself. [eBPF Docs](https://docs.ebpf.io/linux/helper-function/bpf_map_lookup_elem/)

```c
if (count)
    __sync_fetch_and_add(count, 1);
```

A lookup can return `NULL`, so we check the pointer before dereferencing it.

But couldn't we have simply written:

```c
if (count)
    (*count)++;
```

Machines usually have multiple CPU cores, and multiple CPUs can execute our eBPF program simultaneously. That can cause synchronisation issues and a *race condition*. To prevent this, we use an **atomic operation**.

```c
__sync_fetch_and_add(count, 1);
```

This increments the value by one atomically and returns its previous value, which we ignore. There are many [more functions for concurrency](https://docs.ebpf.io/linux/concepts/concurrency/).

The atomic operation protects only this individual counter update. It does not synchronise userspace reads or make a collection of counters a consistent snapshot; we will return to that when the monitor reads several protocol counters.

For a high-rate per-packet counter on a multi-core system, `BPF_MAP_TYPE_PERCPU_ARRAY` is often a better fit: each CPU updates its own value without contending on a shared cache line, and userspace sums the values. We use a single shared array here because it keeps the examples simpler.

We can even inspect the BPF instructions generated for this operation.

```bash
llvm-objdump -d main.bpf.o
```

On my machine, the atomic instruction is:

```asm
r1 = atomic_fetch_add((u64 *)(r0 + 0x0), r1)
```

On BPF targets without the atomic fetch-add instruction (`-mcpu=v1` or `v2`), the compiler emits the equivalent `lock *(u64 *)(r0 + 0) += r1`. In both cases the update is atomic and we ignore the returned value.

---

#### Attaching to network interface

Let's inspect actual traffic by attaching our program to the loopback interface, `lo`. We can generate traffic locally without touching another interface.

> [!WARNING]
> `lo` may already be in use by other XDP programs. Many programs can be attached to the same interface, so check what is there and make sure it is safe before attaching or detaching anything. Results may vary between systems because other loopback traffic cannot be predicted.

First, check whether an XDP program is already attached to it.

```bash
sudo bpftool net show dev lo
```

Assuming there isn't one, attach our program.

```bash
sudo bpftool net attach xdpgeneric pinned /sys/fs/bpf/monitor dev lo
```

Confirm the attachment.

```bash
sudo bpftool net show dev lo
```

We're using `xdpgeneric` here because the loopback interface does not provide a native XDP hook. Linux supports multiple modes of XDP execution.

| Mode | Execution point |
|---|---|
| `xdpgeneric` | After the kernel has created an `sk_buff` |
| `xdpdrv` | Inside the network driver |
| `xdpoffload` | On a supported network interface card |

In generic mode, the kernel runs the program on an allocated `sk_buff` early in the receive path, before delivering the packet to sockets or userspace; it does not run inside the driver. This lets us use XDP even when the network driver or interface lacks native XDP support, but it happens after `sk_buff` allocation rather than at the earliest driver level. [bpftool-net documentation](https://github.com/libbpf/bpftool/blob/main/docs/bpftool-net.rst)

Let's monitor the contents of our map every second.

```bash
sudo watch -n 1 bpftool map dump pinned /sys/fs/bpf/monitor_maps/packet_count
```

Open another terminal.

```bash
ping -c 10 127.0.0.1
```

Observe the counter. If all ten requests get a reply and there is no other loopback traffic, our counter will increase by **20**.

*But we only sent 10 packets. Why 20?*

Each ICMP Echo Request and its Echo Reply both pass through the loopback interface. That gives us 10 requests and 10 replies.

##### Detach

```bash
sudo bpftool net detach xdpgeneric dev lo
```

---

### Writing a userspace program

The counter tells us how many packets have arrived. What if we want *packets per second*? (We have a state for our single ebpf program running multiple times, now we need to do operations to that state).

That needs the previous reading and the elapsed time, and the eBPF side is a poor place for it: there's no floating point, a tiny stack, and every instruction we add runs on every packet. Instead, we keep the kernel side minimal, just increment a counter, and let a userspace program read the map periodically and do the math. It's also the natural place to print results, export metrics and manage the program's lifecycle.

Here we use `libbpf`.

Create a file named `main.cpp`. We use C++ for the userspace program, but keep the examples deliberately close to the libbpf C API: plain structs, function calls and explicit error handling instead of custom RAII wrappers. That keeps the eBPF concepts in focus; production C++ code can of course wrap file descriptors in RAII. Our eBPF program stays in C.

```cpp
#include <bpf/bpf.h>
#include <chrono>
#include <stdio.h>
#include <unistd.h>

int main(void)
{
    int map_fd = bpf_obj_get("/sys/fs/bpf/monitor_maps/packet_count");

    if (map_fd < 0) {
        perror("bpf_obj_get");
        return 1;
    }

    __u32 key = 0;
    __u64 previous_count;
    __u64 current_count;

    if (bpf_map_lookup_elem(map_fd, &key, &previous_count)) {
        perror("bpf_map_lookup_elem");
        close(map_fd);
        return 1;
    }

    auto previous_time = std::chrono::steady_clock::now();

    while (1) {
        sleep(1);

        if (bpf_map_lookup_elem(map_fd, &key, &current_count)) {
            perror("bpf_map_lookup_elem");
            close(map_fd);
            return 1;
        }

        auto current_time = std::chrono::steady_clock::now();

        std::chrono::duration<double> elapsed = current_time - previous_time;
        __u64 packets = current_count - previous_count;

        printf("Packets/sec: %.2f\n", (double)packets / elapsed.count());

        previous_count = current_count;
        previous_time = current_time;
    }
}
```

Attach our program again and run this file. Make sure the program and map are still pinned.

```bash
sudo bpftool net attach xdpgeneric pinned /sys/fs/bpf/monitor dev lo
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
sudo ./monitor
```

Generate some traffic using `ping` again and check the packet rate.

> [!NOTE]
> `sleep(1)` does not guarantee an exact one-second interval. The program records `std::chrono::steady_clock` timestamps and divides by the actual elapsed time, so a delayed wake-up does not inflate the reported rate. `steady_clock` is monotonic and unaffected by changes to the wall clock. The rate is still a sample between readings, not an instantaneous measurement.

#### What is this code doing?

```c
int map_fd = bpf_obj_get("/sys/fs/bpf/monitor_maps/packet_count");
```

The pin we created earlier now lets us open the map from a new process. `bpf_obj_get()` uses the `BPF_OBJ_GET` command of the `bpf()` syscall to obtain a file descriptor for a pinned BPF object. [eBPF Docs](https://docs.ebpf.io/ebpf-library/libbpf/userspace/bpf_obj_get/)

We can use this file descriptor to interact with our map.

```c
bpf_map_lookup_elem(map_fd, &key, &current_count);
```

We remember `bpf_map_lookup_elem()`, we used it in our eBPF program like:

```c
// Function in the bpf program
__u64e*count = bpf_map_lookup_elem(&packet_count, &key);
```

Wait! eBPF version accepted two arguments. Why does the userspace call need three?

Well, they are two different functions that just happen to share a name.

Inside our eBPF program, `bpf_map_lookup_elem()` is a helper function. For the array map used here, it returns a **pointer to the value** in the map's kernel-managed storage, so writes through it modify the map. That pointer's use is subject to verifier rules and the map type's lifetime constraints; the helper does not promise that a returned pointer can be retained indefinitely. In this program we use it immediately and do not keep it beyond the current lookup.

In userspace, `bpf_map_lookup_elem()` is a libbpf function that uses the `BPF_MAP_LOOKUP_ELEM` command of the `bpf()` syscall. The kernel **copies the value** into the memory location specified by the third argument. [eBPF Docs](https://docs.ebpf.io/ebpf-library/libbpf/userspace/bpf_map_lookup_elem/)

This also means that if we write: `current_count++` in our userspace program, the value stored in our map remains unchanged.

---

### Loading and attaching from userspace

We have written a userspace program to monitor network traffic. However, to set it up from scratch, we first have to load our eBPF program, pin the map and attach the program to a network interface using `bpftool`. Kind of tedious and full of friction.

We can do all of this from our userspace program itself. `bpftool` itself uses libbpf, so we can use the same library to perform these operations. First, let's detach our previous program and remove the pins we created earlier.

> [!IMPORTANT]
> Make sure the attached program is ours before detaching it. Compare the program ID in `sudo bpftool net show dev lo` with the ID in `sudo bpftool prog show pinned /sys/fs/bpf/monitor`.

```bash
sudo bpftool net detach xdpgeneric dev lo

sudo rm /sys/fs/bpf/monitor
sudo rm /sys/fs/bpf/monitor_maps/packet_count
sudo rmdir /sys/fs/bpf/monitor_maps
```

The check above matters because detaching an XDP program from `lo` can affect other programs or users of the interface.

We don't need to make any changes to `main.bpf.c`.

Let's modify `main.cpp`.

```cpp
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <chrono>
#include <errno.h>
#include <linux/if_link.h>
#include <net/if.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static void cleanup(struct bpf_object *obj, int link_fd)
{
    if (link_fd >= 0)
        close(link_fd);
    if (obj)
        bpf_object__close(obj);
}

int main(void)
{
    struct bpf_object *obj = nullptr;
    struct bpf_program *prog = nullptr;

    int prog_fd = -1;
    int map_fd = -1;
    int link_fd = -1;

    unsigned int if_index = 0;

    __u32 key = 0;
    __u64 previous_count = 0;
    __u64 current_count = 0;

    obj = bpf_object__open_file("main.bpf.o", nullptr);

    if (!obj) {
        fprintf(stderr, "Failed to open BPF object: %s\n", strerror(errno));
        return 1;
    }

    int err = bpf_object__load(obj);

    if (err) {
        fprintf(stderr, "Failed to load BPF object: %s\n", strerror(-err));
        cleanup(obj, link_fd);
        return 1;
    }

    prog = bpf_object__find_program_by_name(obj, "handle_packet");

    if (!prog) {
        fprintf(stderr, "Program 'handle_packet' not found: %s\n",
                strerror(errno));
        cleanup(obj, link_fd);
        return 1;
    }

    prog_fd = bpf_program__fd(prog);

    if (prog_fd < 0) {
        fprintf(stderr, "Failed to get program FD: %s\n", strerror(errno));
        cleanup(obj, link_fd);
        return 1;
    }

    map_fd = bpf_object__find_map_fd_by_name(obj, "packet_count");

    if (map_fd < 0) {
        fprintf(stderr, "Map 'packet_count' not found: %s\n",
                strerror(errno));
        cleanup(obj, link_fd);
        return 1;
    }

    if_index = if_nametoindex("lo");

    if (!if_index) {
        perror("if_nametoindex");
        cleanup(obj, link_fd);
        return 1;
    }

    LIBBPF_OPTS(bpf_link_create_opts, opts, .flags = XDP_FLAGS_SKB_MODE);
    link_fd = bpf_link_create(prog_fd, if_index, BPF_XDP, &opts);

    if (link_fd < 0) {
        perror("bpf_link_create");
        cleanup(obj, link_fd);
        return 1;
    }

    auto previous_time = std::chrono::steady_clock::now();

    while (1) {
        sleep(1);

        if (bpf_map_lookup_elem(map_fd, &key, &current_count)) {
            perror("bpf_map_lookup_elem");
            cleanup(obj, link_fd);
            return 1;
        }

        auto current_time = std::chrono::steady_clock::now();

        std::chrono::duration<double> elapsed = current_time - previous_time;
        __u64 packets = current_count - previous_count;

        printf("Packets/sec: %.2f\n", (double)packets / elapsed.count());

        previous_count = current_count;
        previous_time = current_time;
    }
}
```

Notice the ownership split. `link_fd` is a file descriptor returned by `bpf_link_create()` and is owned by our process, so `cleanup()` closes it explicitly. The program and map descriptors returned by `bpf_program__fd()` and `bpf_object__find_map_fd_by_name()` are borrowed from `obj`: `bpf_object__close(obj)` releases them, and closing them separately would risk a double close. `cleanup()` only releases resources; every error path reports its own reason and decides its own exit status. This error handling assumes libbpf 1.0 or newer: `bpf_object__open_file()` returns `nullptr` on failure, and APIs report errors as negative errno values.

Compile and run it.

```bash
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
sudo ./monitor
```

In another terminal, check whether our program is attached.

```bash
sudo bpftool net show dev lo
```

Generate some traffic.

```bash
ping -i 0.2 127.0.0.1
```

Traffic continues to pass as before.

Terminate our userspace program with `Ctrl+C` and check the interface again.

```bash
sudo bpftool net show dev lo
```

Our eBPF program is gone because we didn't pin it or explicitly keep the link alive. Later, when another process needs access to a map, we'll pin that map explicitly.

#### Opening and loading the object file

```cpp
obj = bpf_object__open_file("main.bpf.o", nullptr);
```

We inspected the ELF sections earlier; `bpf_object__open_file()` parses this file and identifies the programs, maps and other information required to load our eBPF program.

At this point, our eBPF program is still in userspace.

```c
bpf_object__load(obj);
```

This is where libbpf creates the maps, resolves relocations and requests the kernel to load and verify our program. [The Linux Kernel documentation](https://docs.kernel.org/bpf/libbpf/libbpf_overview.html)

#### Obtaining the file descriptors

```c
prog = bpf_object__find_program_by_name(obj, "handle_packet");

prog_fd = bpf_program__fd(prog);
map_fd = bpf_object__find_map_fd_by_name(obj, "packet_count");
```

An ELF object file can contain multiple eBPF programs and maps. We use their names to identify the ones we need.

You might have noticed that we no longer use `bpf_obj_get()` to obtain the file descriptor of our map. Earlier, `bpftool` created the map. We needed some way to access that map from a different process, so we pinned it. This time, our own process creates the map. We already have access to its file descriptor.

#### Attaching the program

```c
if_index = if_nametoindex("lo");
```

Linux assigns an integer index to each network interface. `if_nametoindex()` retrieves this index using the interface name. We can now attach our program.

```c
LIBBPF_OPTS(bpf_link_create_opts, opts, .flags = XDP_FLAGS_SKB_MODE);

link_fd = bpf_link_create(prog_fd, if_index, BPF_XDP, &opts);
```

`bpf_link_create()` takes an options structure. `LIBBPF_OPTS` declares and initialises one for us:

```c
LIBBPF_OPTS(bpf_link_create_opts, opts, .flags = XDP_FLAGS_SKB_MODE);
```

The macro zero-initialises `opts`, records the structure size in `.sz`, and applies the initialiser `.flags = XDP_FLAGS_SKB_MODE`. `XDP_FLAGS_SKB_MODE` selects generic XDP mode, matching the earlier `xdpgeneric` command. In C++ the macro expands to a designated initialiser, which is standard in C++20; the build commands below pass `-std=c++20`. See the [libbpf `bpf.h` header](https://github.com/libbpf/libbpf/blob/master/src/bpf.h) for the options definition.

We then create the link:

```c
link_fd = bpf_link_create(prog_fd, if_index, BPF_XDP, &opts);
```

We ask libbpf to create an attachment between our loaded BPF program and the network interface.

The arguments are:

| Argument | Meaning |
|---|---|
| `prog_fd` | File descriptor of the loaded BPF program |
| `if_index` | Index identifying the network interface |
| `BPF_XDP` | The type of attachment we want to create |
| `&opts` | Address of the options structure |

You may see `bpf_program__attach_xdp()` used for XDP attachments; it does not take link options, so we use `bpf_link_create()` to force generic mode with `XDP_FLAGS_SKB_MODE`. Larger projects often use libbpf skeletons and CO-RE, but those are not required for this walkthrough.

The kernel creates a BPF link object representing this attachment and returns a file descriptor for it.

That returned descriptor is stored in `link_fd`.

Compatibility note: XDP support in `bpf_link_create()` requires Linux 5.9 or newer. The libbpf API used in these examples is available in libbpf 1.0+, and the `autoattach` option used in the uprobe section requires bpftool 7.1+. The examples target that minimum environment; the code in this article was compiled with clang 23, libbpf 1.7 and bpftool 7.7. On an older kernel, the C++ program can compile successfully and still fail at runtime when it tries to create the XDP link.

#### BPF links

We have used two types of BPF objects:

- **Programs** contain the instructions we want the kernel to execute.
- **Maps** store the data our programs use.

Another object type we need here is the **BPF link**. (Other BPF object types exist as well.)

A BPF link represents an **attachment** between a BPF program and its attachment point. In our case, it represents the attachment of `handle_packet` to the XDP hook of the loopback interface. Just like programs and maps, BPF links have file descriptors. [eBPF Docs](https://docs.ebpf.io/ebpf-library/libbpf/userspace/bpf_link_create/)

The reference counting we saw with pinning applies here too.

The relationship is:

```text
prog_fd
    loaded XDP program

if_index
    network interface

bpf_link_create(...)
    attach the program to that interface

link_fd
    file descriptor representing the attachment
```

As long as this link remains alive, the XDP program remains attached. If the map lookup fails, the error path calls `cleanup()`, which closes `link_fd`:

```c
if (link_fd >= 0)
    close(link_fd);
```

Closing the link descriptor releases our reference to the BPF link.

*But we pressed `Ctrl+C`. We never reached `close(link_fd)`. Who closed the file descriptor?*

The operating system did.

By default, [`Ctrl+C` sends `SIGINT`](https://man7.org/linux/man-pages/man7/signal.7.html), which terminates our program. The kernel [closes its file descriptors](https://man7.org/linux/man-pages/man2/_exit.2.html) when it exits. Since we held the **last reference** to the link, the kernel destroys the link and detaches our eBPF program.

---

## Inspecting packets

Our programs have only counted packets. To distinguish IPv4 from IPv6, we need to inspect the packet headers.

Suppose we only want to count **IPv4 packets**. How do we distinguish an IPv4 packet from an IPv6 packet? For that, we need to look at the Ethernet header.

### Ethernet header

An Ethernet II frame starts with a 14-byte header. This example assumes an untagged Ethernet frame; VLAN-tagged frames insert extra fields before the IPv4 header and would need additional parsing.

| Field | Size | Description |
|---|---:|---|
| Destination MAC address | 6 bytes | Destination hardware address |
| Source MAC address | 6 bytes | Source hardware address |
| EtherType | 2 bytes | Protocol encapsulated in the frame |

We're particularly interested in the last field, **EtherType**.

| EtherType | Protocol |
|---|---|
| `0x0800` | IPv4 |
| `0x0806` | ARP |
| `0x86DD` | IPv6 |

Linux already provides a structure representing this header in [`linux/if_ether.h`](https://github.com/torvalds/linux/blob/master/include/uapi/linux/if_ether.h).

```c
struct ethhdr {
    unsigned char h_dest[ETH_ALEN];
    unsigned char h_source[ETH_ALEN];
    __be16 h_proto;
} __attribute__((packed));
```

`ETH_ALEN` is defined as `6`. It looks as though we only need to access `h_proto` and compare it with IPv4's EtherType, `0x0800`; we will need to handle byte order before that comparison is correct.

But how do we access the packet itself?

#### Accessing packet data

Our eBPF program receives one argument:

```c
int handle_packet(struct xdp_md *ctx)
```

We haven't used it yet.

```c
struct xdp_md {
    __u32 data;
    __u32 data_end;
    __u32 data_meta;
    __u32 ingress_ifindex;
    __u32 rx_queue_index;
    __u32 egress_ifindex;
};
```

We are interested in the first two fields.

- `data` gives us the address of the beginning of the packet data.
- `data_end` gives us the address immediately after the last directly accessible byte.

```c
void *data = (void *)(long)ctx->data;
void *data_end = (void *)(long)ctx->data_end;
```

Since the Ethernet header is at the beginning of our packet, we can simply write:

```c
struct ethhdr *eth = data;
```

```ai-insert-canvas
Accessing packet data

next, previous, restart = buttons(3);

Show a horizontal memory layout of a packet.

[Destination MAC][Source MAC][EtherType][Payload]
[    6 bytes    ][  6 bytes ][ 2 bytes ][       ]

c = next.timeline;

c: 0 {
    Show the entire packet as a continuous block of memory.

    Place a pointer named "data" at the beginning.
    Place a pointer named "data_end" immediately after the last byte.
}

c: 1 {
    Highlight the first 14 bytes.

    Place a pointer named "eth" at the same address as "data".

    description(
        "We interpret the first 14 bytes of the packet
         as a struct ethhdr."
    );
}

c: 2 {
    Highlight only bytes 12 and 13.

    Show the expression "eth->h_proto".

    Display the values 0x08 and 0x00.
}

c: 3 {
    Place a pointer named "eth + 1" at byte offset 14.

    description(
        "Adding one to eth advances the pointer
         by sizeof(struct ethhdr) bytes."
    );
}
```

Let's modify our program to inspect the Ethernet header.

Include two additional headers in `main.bpf.c`. Put the Linux UAPI header before the libbpf headers; include order matters for some kernel type definitions.

```c
#include <linux/if_ether.h>
#include <bpf/bpf_endian.h>
```

Replace `handle_packet()` with the following function.

```c
SEC("xdp")
int handle_packet(struct xdp_md *ctx)
{
    void *data = (void *)(long)ctx->data;
    struct ethhdr *eth = data;

    if (eth->h_proto != bpf_htons(ETH_P_IP)) {
        return XDP_PASS;
    }

    __u32 key = 0;
    __u64 *count = bpf_map_lookup_elem(&packet_count, &key);

    if (count) {
        __sync_fetch_and_add(count, 1);
    }

    return XDP_PASS;
}
```

Compile and run it.

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
sudo ./monitor
```

Oops! compilation succeeds, but loading fails in the verifier. The verifier has run on every program we loaded so far: in the maps example, it is why we needed the `if (count)` check before dereferencing a map value. Here it rejects an access it cannot prove stays within the packet.


### Safe eBPF code

libbpf prints the verifier log to stderr when a program fails to load. When `bpf_object__load()` fails, libbpf retries with verifier logging enabled and wraps the captured kernel log between `-- BEGIN PROG LOAD LOG --` and `-- END PROG LOAD LOG --`. Our loader also reports the error code returned by `bpf_object__load()`: it returns a negative errno value, so `strerror(-err)` turns it into a readable message.

The exact diagnostic depends on the kernel and loader version. On my system (Linux 7.3.9 with libbpf 1.7), the verifier reported the following output:

```text
libbpf: prog 'handle_packet': BPF program load failed: Permission denied
libbpf: prog 'handle_packet': -- BEGIN PROG LOAD LOG --
0: R1=ctx() R10=fp0
; void *data = (void *)(long)ctx->data; @ main.bpf.c:16
0: (61) r1 = *(u32 *)(r1 +0)          ; R1=pkt(r=0)
; if (eth->h_proto != bpf_htons(ETH_P_IP)) { @ main.bpf.c:19
1: (71) r2 = *(u8 *)(r1 +12)
invalid access to packet, off=12 size=1, R1(id=0,off=12,r=0)
R1 offset is outside of the packet
processed 2 insns (limit 1000000) max_states_per_insn 0 total_states 0 peak_states 0 mark_read 0
-- END PROG LOAD LOG --
libbpf: prog 'handle_packet': failed to load: Permission denied
libbpf: failed to load object 'main.bpf.o'
Failed to load BPF object: Permission denied
```

The verifier rejected instruction 1, which reads one byte at offset 12 from the packet: `invalid access to packet, off=12 size=1` because no bounds check proved that the access is inside the packet.

libbpf prints this log to stderr when loading fails. You can also request verifier output from `bpftool` with `sudo bpftool -d prog load main.bpf.o /sys/fs/bpf/monitor`, or configure libbpf yourself by passing `bpf_object_open_opts` with `.kernel_log_level` set when opening the object:

```c
LIBBPF_OPTS(bpf_object_open_opts, open_opts, .kernel_log_level = 1);

obj = bpf_object__open_file("main.bpf.o", &open_opts);
```

Per-program log buffers are also available through `bpf_program__set_log_buf()` and `bpf_program__set_log_level()`.

Consider the following line.

```c
struct ethhdr *eth = data;
```

We are telling the compiler to interpret the memory starting at `data` as a `struct ethhdr`. But what guarantees that we have at least 14 bytes of packet data available to us? Nothing.

Suppose we receive a packet with only 10 bytes of accessible data. When we try to access `eth->h_proto`, we attempt to read bytes at offsets 12 and 13, both of which lie outside the packet boundary.

We can use `data_end` to check whether the entire Ethernet header lies within the packet boundary.

```c
void *data = (void *)(long)ctx->data;
void *data_end = (void *)(long)ctx->data_end;

struct ethhdr *eth = data;

if ((void *)(eth + 1) > data_end) {
    return XDP_PASS;
}
```

*Why `eth + 1`?*

`eth` is a pointer to a `struct ethhdr`. According to C's pointer arithmetic, incrementing it by one advances it by `sizeof(struct ethhdr)` bytes, which in our case is 14.

The following two expressions therefore refer to the same address.

```c
(void *)(eth + 1)
(char *)data + sizeof(struct ethhdr)
```

If this address exceeds `data_end`, we simply let the packet pass without counting it. Otherwise, we have established that at least 14 bytes are available to us.

The interesting bit here is that the **verifier keeps track of these checks**. It can now establish that accessing `eth->h_proto` is safe on the execution path that follows this check. [Linux Kernel Documentation — Direct packet access](https://docs.kernel.org/bpf/verifier.html#direct-packet-access)

Add this check immediately before accessing `eth->h_proto`.

```c
if ((void *)(eth + 1) > data_end) {
    return XDP_PASS;
}

if (eth->h_proto != bpf_htons(ETH_P_IP)) {
    return XDP_PASS;
}
```

Compile and run the program again.

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
sudo ./monitor
```

This time, the program loads successfully. However, there is still one thing we haven't discussed.

```c
bpf_htons(ETH_P_IP)
```

We already know that the EtherType for IPv4 is `0x0800`. Why couldn't we simply compare `eth->h_proto` with `0x0800`?

### Byte order

Consider the following 16-bit integer.

```c
__u16 value = 0x0800;
```

The **numeric value** is `0x0800`. Its **byte representation** in memory depends on the architecture of your machine. Assuming address `0x1000`, the two bytes are stored as:

| Byte order | Address `0x1000` | Address `0x1001` |
|---|---|---|
| Little-endian | `0x00` | `0x08` |
| Big-endian | `0x08` | `0x00` |

In *little-endian* systems, the least significant byte is stored at the lowest memory address. In *big-endian* systems, the most significant byte is stored at the lowest memory address.

```ai-instruction-html-begin endianness-visual
Collapse the endianness visual under the summary "Visual: value vs bytes in memory".
```

- Host numeric value `ETH_P_IP`: `0x0800`
- `0x0800` stored little-endian: bytes `00 08`
- `0x0800` stored big-endian: bytes `08 00`
- Network byte order (big-endian) bytes for `0x0800`: `08 00`
- Reading network bytes `08 00` as a 16-bit integer on little-endian: `0x0008`
- Reading network bytes `08 00` as a 16-bit integer on big-endian: `0x0800`

```ai-instruction-html-end
```

Imagine two machines with different byte orders communicating over a network. How do they agree on the interpretation of these bytes? They use a convention called **network byte order**, which is big-endian. [Linux Manual — byteorder(3)](https://man7.org/linux/man-pages/man3/byteorder.3.html)

In our case, the EtherType field of an IPv4 packet contains the following two bytes in network byte order.

```text
Network bytes:      08 00
Host integer value: 0x0008 (little-endian)
Protocol constant:  0x0800 (ETH_P_IP)
```

The important part is that a numeric value and its byte representation are not the same thing. `ETH_P_IP` is a host-order numeric constant with value `0x0800`. The `eth->h_proto` field holds two bytes in network byte order, which are `08 00` for IPv4. If we read those bytes directly as a 16-bit integer on a little-endian machine, we get `0x0008`, not `0x0800`.

Writing

```c
if (eth->h_proto != 0x0800) {
    return XDP_PASS;
}
```

would cause us to skip the very packets we want to count.

The [`bpf/bpf_endian.h`](https://github.com/libbpf/libbpf/blob/master/src/bpf_endian.h) header from libbpf defines macros used while compiling BPF programs, not a runtime byte-swapping service. They expand to byte-swap operations for the target architecture, or to no-ops when its byte order already matches.

| Macro | Conversion |
|---|---|
| `bpf_htons()` | Host to network, 16 bits |
| `bpf_htonl()` | Host to network, 32 bits |
| `bpf_ntohs()` | Network to host, 16 bits |
| `bpf_ntohl()` | Network to host, 32 bits |

We can either convert our constant to network byte order, or convert the EtherType field to host byte order. Both are equivalent.

Convert the constant to network byte order:

```c
if (eth->h_proto != bpf_htons(ETH_P_IP)) {
    return XDP_PASS;
}
```

Or convert the field to host byte order:

```c
if (bpf_ntohs(eth->h_proto) != ETH_P_IP) {
    return XDP_PASS;
}
```

---

### Testing our program

Let's generate some IPv4 traffic.

```bash
ping -4 -i 0.2 127.0.0.1
```

While `ping` runs, our monitor reports approximately 10 packets per second. Stop `ping` and generate some IPv6 traffic.

```bash
ping -6 -i 0.2 ::1
```

`::1` is the IPv6 loopback address. Assuming there is no other IPv4 traffic on our loopback interface, our monitor now reports zero packets per second.

Notice that `ping` still receives replies in both cases. We return `XDP_PASS` for both, so both pass. **We are only filtering the count**.

> [!NOTE]
> The loopback interface supplies a synthetic Ethernet header, which is why this check works on `lo`. On a real interface, VLAN-tagged frames would need extra handling before the IPv4 header begins.

What if we want to distinguish IPv4 packets by their protocol field as well, with separate counters for TCP, UDP and ICMP?

### Inspecting the IPv4 header

Much like the Ethernet header contains a field specifying the protocol encapsulated in the Ethernet frame, the IPv4 header contains a field specifying the protocol encapsulated in the IP packet. Conveniently, this field is called `protocol`.

Linux provides a structure representing the IPv4 header in [`linux/ip.h`](https://github.com/torvalds/linux/blob/master/include/uapi/linux/ip.h).

```c
// Simplified definition
struct iphdr {
    __u8 ihl:4,
         version:4;
    __u8 tos;
    __be16 tot_len;
    __be16 id;
    __be16 frag_off;
    __u8 ttl;
    __u8 protocol;
    __sum16 check;
    __be32 saddr;
    __be32 daddr;
};
```

For now, we are only interested in `protocol`.

| Protocol | Value | Linux constant |
|---|---:|---|
| ICMP | 1 | `IPPROTO_ICMP` |
| TCP | 6 | `IPPROTO_TCP` |
| UDP | 17 | `IPPROTO_UDP` |

The complete list of assigned protocol numbers is available [here](https://www.iana.org/assignments/protocol-numbers/protocol-numbers.xhtml). How do we access the IPv4 header? We use the same kind of bounds check as for the Ethernet header.

```c
if ((void *)(eth + 1) > data_end) {
    return XDP_PASS;
}
```

What exactly does `eth + 1` point to?

```ai-insert-canvas
Accessing the IPv4 header

next, previous, restart = buttons(3);

Layout {
    [ Ethernet Header ][ IPv4 Header ][ Payload ]
}

c: 0 {
    Highlight Ethernet Header.
    Show pointer eth at offset 0.
    Show pointer data_end at the end of the packet.
}

c: 1 {
    Show pointer eth + 1 at offset 14.
    Highlight the beginning of IPv4 Header.
}

c: 2 {
    Introduce pointer ip at the same address as eth + 1.
    Display:

    struct iphdr *ip = (void *)(eth + 1);
}

c: 3 {
    Expand IPv4 Header.
    Highlight the protocol field at offset 9
    relative to the beginning of the IPv4 header.

    Display ip->protocol.
}
```

In our case, it points to the beginning of the IPv4 header.

```c
struct iphdr *ip = (void *)(eth + 1);
```

And of course, we need to perform another bounds check.

```c
if ((void *)(ip + 1) > data_end) {
    return XDP_PASS;
}
```

The bounds check proves **memory safety**: the fixed 20-byte IPv4 header lies inside the accessible packet, so reading its fields will not go out of bounds. It does not prove **protocol validity**: we have not checked that `ip->version == 4` or `ip->ihl >= 5`, nor that the declared total length matches the packet. The verifier can guarantee safe memory access, but it cannot know whether those bytes represent a valid IPv4 header. We keep this example simple and rely only on the fields we read; if our decision depended on a valid IPv4 header, we would check it explicitly. The same distinction applies whenever code consumes untrusted input.

We can now access `ip->protocol`. Notice that we don't need to perform any byte order conversion here. That is because `protocol` occupies a single byte.

> [!NOTE]
> The IPv4 header can contain additional options. `sizeof(struct iphdr)` gives us the size of the fixed portion of the header, which is 20 bytes. This is sufficient to access the `protocol` field.
>
> Reading `ip->protocol` only gives us the protocol number in the IPv4 header. It does not verify that a complete transport header is present. Non-first IPv4 fragments carry the same protocol number without a transport header, and we have not checked `ihl` or bounds-checked into the transport header. At this stage we are counting IPv4 packets by protocol number, not parsing full TCP, UDP or ICMP packets. Before inspecting fields such as TCP or UDP ports, we would need to account for IPv4 options (`ihl * 4`), ignore non-first fragments, and verify the transport header fits before reading it.

---

### Maintaining multiple counters

We have another problem. Our map can only store a single counter. We could declare three separate maps, one for each protocol. But we already have an array. What if we simply use the protocol number as an index into this array?

| Index | Stores |
|---:|---|
| 0 | Protocol 0 packet count |
| 1 | Protocol 1 packet count (ICMP protocol field) |
| ... | ... |
| 6 | Protocol 6 packet count (TCP protocol field) |
| ... | ... |
| 17 | Protocol 17 packet count (UDP protocol field) |
| ... | ... |
| 255 | Protocol 255 packet count |

Since `protocol` is an unsigned 8-bit integer, it can have 256 distinct values.

All we need to do is change our map declaration.

```c
struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 256);
    __type(key, __u32);
    __type(value, __u64);
} packet_count SEC(".maps");
```

And replace

```c
__u32 key = 0;
```

with

```c
__u32 key = ip->protocol;
```

That's it. We can now maintain a separate counter for every possible IPv4 protocol number. These count IPv4 packets whose header has that protocol value; they do not check for a complete transport-layer header.

---

#### Putting it all together

Our `main.bpf.c` now looks like this.

```c
// Putting these includes after bpf includes can cause errors
// about missing some definitions
#include <linux/bpf.h>
#include <linux/if_ether.h>
#include <linux/ip.h>

#include <bpf/bpf_endian.h>
#include <bpf/bpf_helpers.h>

struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 256);
    __type(key, __u32);
    __type(value, __u64);
} packet_count SEC(".maps");

SEC("xdp")
int handle_packet(struct xdp_md *ctx)
{
    void *data = (void *)(long)ctx->data;
    void *data_end = (void *)(long)ctx->data_end;

    struct ethhdr *eth = data;

    if ((void *)(eth + 1) > data_end) {
        return XDP_PASS;
    }

    if (eth->h_proto != bpf_htons(ETH_P_IP)) {
        return XDP_PASS;
    }

    struct iphdr *ip = (void *)(eth + 1);

    if ((void *)(ip + 1) > data_end) {
        return XDP_PASS;
    }

    __u32 key = ip->protocol;

    __u64 *count = bpf_map_lookup_elem(&packet_count, &key);

    if (count) {
        __sync_fetch_and_add(count, 1);
    }

    return XDP_PASS;
}

char _license[] SEC("license") = "GPL";
```

Compile it.

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
```

Before we run our monitor, however, there is one more thing we need to change. Our userspace program is still reading the value at index `0`. Our map now contains 256 counters. However, we are only interested in three of them.

Include the following header in `main.cpp`.

```cpp
#include <netinet/in.h>
```

This header provides us with the protocol constants we discussed earlier. Replace the following declarations.

```cpp
__u32 key = 0;
__u64 previous_count = 0;
__u64 current_count = 0;
```

With:

```cpp
struct Protocol {
    const char *name;
    __u32 key;
    __u64 previous_count;
};

Protocol protocols[] = {
    {"TCP",  IPPROTO_TCP,  0},
    {"UDP",  IPPROTO_UDP,  0},
    {"ICMP", IPPROTO_ICMP, 0}
};
```

We can now iterate over this array and retrieve the corresponding values from our map. Before entering the monitoring loop, initialise each `previous_count` from the current map value. Otherwise, if the map already contained counts when monitoring began, the first printed interval would include all of those old counts. Add this baseline loop after the map descriptor has been checked:

```cpp
for (auto &protocol : protocols) {
    if (bpf_map_lookup_elem(map_fd, &protocol.key,
                            &protocol.previous_count)) {
        perror("bpf_map_lookup_elem");
        cleanup(obj, link_fd);
        return 1;
    }
}
```

Then replace the `while` loop with the following:

```cpp
while (1) {
    sleep(1);

    for (auto &protocol : protocols) {
        __u64 current_count;

        if (bpf_map_lookup_elem(map_fd, &protocol.key, &current_count)) {
            perror("bpf_map_lookup_elem");
            cleanup(obj, link_fd);
            return 1;
        }

        __u64 packets = current_count - protocol.previous_count;

        printf("%-4s: %-8llu ", protocol.name, (unsigned long long)packets);
        protocol.previous_count = current_count;
    }

    printf("\n");
}
```

Each counter's increment in the eBPF program is atomic, but reading the counters in this loop is not a single atomic snapshot: packets can arrive between lookups, and userspace is reading concurrently with updates. That is acceptable for approximate monitoring, but it is not a consistent view of all traffic at one instant.

Compile and run it.

```bash
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
sudo ./monitor
```

The output looks something like this.

```text
TCP : 0        UDP : 0        ICMP: 0
TCP : 0        UDP : 0        ICMP: 0
TCP : 0        UDP : 0        ICMP: 0
```

Let's generate some traffic.

**ICMP**

```bash
ping -i 0.2 127.0.0.1
```

**TCP**

Start a simple HTTP server in another terminal.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Make a request to it.

```bash
curl http://127.0.0.1:8000
```

**UDP**

We can use `netcat` to create a UDP listener.

```bash
nc -u -l 9000
```

In another terminal, send some data to it.

```bash
echo "Hello" | nc -u -w 1 127.0.0.1 9000
```

Our monitor now displays changes in the respective counters. The exact numbers will vary. Though a single TCP request will cause multiple packets because of the handshake and termination.

---

### Filtering packets

Throughout this article, regardless of what we encountered inside a packet, we have always returned the same value.

```c
return XDP_PASS;
```

We discussed other XDP return values earlier; one is `XDP_DROP`. Let's try it.

Suppose we want to drop all incoming IPv4 packets whose protocol field is ICMP on our loopback interface. We already know how to identify them from the IPv4 header. All we need to do is change what happens once we identify one.

Include the following header in `main.bpf.c`:

```c
#include <linux/in.h>
```

`linux/in.h` is the kernel UAPI header that defines the `IPPROTO_*` constants for the BPF program. Userspace uses libc's `<netinet/in.h>` instead. `linux/ip.h` is already included from the earlier step.

Modify the last few lines of `handle_packet()`.

```c
__u32 key = ip->protocol;
__u64 *count = bpf_map_lookup_elem(&packet_count, &key);

if (count) {
    __sync_fetch_and_add(count, 1);
}

if (ip->protocol == IPPROTO_ICMP) {
    return XDP_DROP;
}

return XDP_PASS;
```

That's it. Stop the previous instance of our monitor, compile the eBPF program and run it again.

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
sudo ./monitor
```

In another terminal, run:

```bash
ping -c 5 -W 1 127.0.0.1
```

The output looks something like this.

```text
PING 127.0.0.1 (127.0.0.1) 56(84) bytes of data.

--- 127.0.0.1 ping statistics ---
5 packets transmitted, 0 received, 100% packet loss
```

There are two interesting things happening here.

**First, why are we still counting packets if we are dropping them?**

```c
if (count) {
    __sync_fetch_and_add(count, 1);
}

if (ip->protocol == IPPROTO_ICMP) {
    return XDP_DROP;
}
```

We increment the counter before returning `XDP_DROP`. Discarding the packet does not undo the changes we made to our map.

**Second, why did the counter increase by 5 instead of 10?**

Earlier, ten pings produced 20 packets: ten Echo Requests and ten Echo Replies. Here we sent five pings. The kernel discards each request at the XDP hook before the ICMP implementation can generate a reply, so the counter sees the five requests and no replies. [eBPF Docs](https://docs.ebpf.io/linux/program-type/BPF_PROG_TYPE_XDP/)

Try making an HTTP request to our local server again.

```bash
curl http://127.0.0.1:8000
```

If the server is still running, the request succeeds.

We now have a working packet filter. Its only limitation is that the rule is compiled into the program.

---

### Configuring our packet filter at runtime

Suppose we want to allow ICMP packets and drop UDP packets instead, based on the IPv4 protocol field.

That means changing

```c
if (ip->protocol == IPPROTO_ICMP)
```

to

```c
if (ip->protocol == IPPROTO_UDP)
```

Then we recompile the program, unload the previous one and load the new one.

But do we really have to recompile our program every time we want to change a filtering rule?

We introduced eBPF maps as a way for programs and userspace to share data. Until now, our maps have only sent information from the eBPF program to userspace.

**What prevents us from doing it the other way around?** Nothing.

Let's declare another map in `main.bpf.c`.

```c
struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 256);
    __type(key, __u32);
    __type(value, __u8);
} blocked SEC(".maps");
```

Much like our `packet_count` map, we will use the protocol number as an index into this array.

However, this time, each element represents whether we want to block a particular protocol.

| Index | Protocol | Value | Action |
|---:|---|---:|---|
| 1 | ICMP | 1 | Drop |
| 6 | TCP | 0 | Pass |
| 17 | UDP | 0 | Pass |

Because all elements of an array map are initialised to zero when the map is created, we allow all protocols by default.

Replace

```c
if (ip->protocol == IPPROTO_ICMP) {
    return XDP_DROP;
}
```

with

```c
__u8 *block = bpf_map_lookup_elem(&blocked, &key);

if (block && *block) {
    return XDP_DROP;
}
```

The `blocked` map must also be reachable from our separate `filter` program later. Instead of pinning it manually with `bpftool`, let our monitor pin the map immediately after loading it. Include `<errno.h>` in `main.cpp`, then add this after `bpf_object__load(obj)` succeeds:

```cpp
struct bpf_map *blocked_map = bpf_object__find_map_by_name(obj, "blocked");

if (!blocked_map) {
    fprintf(stderr, "Map 'blocked' not found: %s\n", strerror(errno));
    cleanup(obj, link_fd);
    return 1;
}

if (unlink("/sys/fs/bpf/blocked") && errno != ENOENT) {
    fprintf(stderr, "Failed to remove old blocked map pin: %s\n",
            strerror(errno));
    cleanup(obj, link_fd);
    return 1;
}

err = bpf_map__pin(blocked_map, "/sys/fs/bpf/blocked");

if (err) {
    fprintf(stderr, "Failed to pin blocked map: %s\n", strerror(-err));
    cleanup(obj, link_fd);
    return 1;
}
```

`bpf_map__pin()` creates a pin for the map at `/sys/fs/bpf/blocked`. We remove any existing pin first so that the path always points to the map created by the running monitor.

Compile and run our program again.

```bash
clang -O2 -g -target bpf -c main.bpf.c -o main.bpf.o
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
sudo ./monitor
```

In another terminal, start a continuous ping.

```bash
ping 127.0.0.1
```

Replies resume.

#### Updating a map from userspace

Before modifying our userspace program, let's use `bpftool` to update the map ourselves.

First, find our newly created map.

```bash
sudo bpftool map show name blocked
```

The output looks something like this.

```text
<id>: array  name blocked  flags 0x0
        key 4B  value 1B  max_entries 256
```

We can use this ID to update the map. Let's block ICMP.

```bash
sudo bpftool map update id <id> key 1 0 0 0 value 1
```

Look at the terminal running `ping`. Replies have stopped.

Then run:

```bash
sudo bpftool map update id <id> key 1 0 0 0 value 0
```

Replies resume.

**We just changed the behaviour of a running eBPF program without recompiling, reloading or reattaching it.**

---

But why did we write `1 0 0 0` instead of simply writing `1`?

Our map declaration uses a four-byte key and a one-byte value:

```c
__type(key, __u32);
__type(value, __u8);
```

Our key occupies four bytes, whereas our value occupies only one.

`bpftool map update` expects us to specify the individual bytes of both the key and the value. [bpftool-map documentation](https://github.com/libbpf/bpftool/blob/main/docs/bpftool-map.rst)

On a little-endian machine, the 32-bit integer `1` has the following representation in memory.

| Byte 0 | Byte 1 | Byte 2 | Byte 3 |
|---|---|---|---|
| `01` | `00` | `00` | `00` |

Similarly, to block UDP (protocol `17`, or `0x11`), write the key bytes in hexadecimal:

```bash
sudo bpftool map update id <id> key 11 00 00 00 value 1
```

We can even block multiple protocols simultaneously since each protocol has its own entry in the map.

---

#### Updating the map using libbpf

Manually specifying the individual bytes of an integer every time we want to update a map is inconvenient.

Fortunately, just like `bpf_map_lookup_elem()`, libbpf provides us with another function.

```cpp
int bpf_map_update_elem(int fd, const void *key, const void *value, __u64 flags);
```

Blocking ICMP now becomes as simple as:

```cpp
__u32 key = IPPROTO_ICMP;
__u8 value = 1;

bpf_map_update_elem(blocked_fd, &key, &value, BPF_ANY);
```

But we have a small problem. Our userspace program is already busy reading packet counters inside an infinite loop.

How do we tell it which protocols to block while it is running?

We could handle commands in another thread, but that would complicate our monitor. We already know that pinned maps can be accessed from another process. Let's use that.

Our monitor already pins the `blocked` map at `/sys/fs/bpf/blocked`, so we can access this map from any process with the required permissions using `bpf_obj_get()`.

---

#### Writing a CLI for our packet filter

It would be convenient if we could change our filtering rules directly from the command line.

```bash
sudo ./filter block icmp
sudo ./filter allow icmp
sudo ./filter block udp
```

Let's create another file named `filter.cpp`.

```cpp
#include <bpf/bpf.h>
#include <netinet/in.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv)
{
    if (argc != 3) {
        fprintf(stderr, "Usage: %s <block|allow> <tcp|udp|icmp>\n",
                argv[0]);
        return 1;
    }

    __u32 key;
    __u8 value;

    if (strcmp(argv[1], "block") == 0)
        value = 1;
    else if (strcmp(argv[1], "allow") == 0)
        value = 0;
    else {
        fprintf(stderr, "Invalid action\n");
        return 1;
    }

    if (strcmp(argv[2], "tcp") == 0)
        key = IPPROTO_TCP;
    else if (strcmp(argv[2], "udp") == 0)
        key = IPPROTO_UDP;
    else if (strcmp(argv[2], "icmp") == 0)
        key = IPPROTO_ICMP;
    else {
        fprintf(stderr, "Invalid protocol\n");
        return 1;
    }

    int blocked_fd = bpf_obj_get("/sys/fs/bpf/blocked");

    if (blocked_fd < 0) {
        perror("bpf_obj_get");
        return 1;
    }

    if (bpf_map_update_elem(blocked_fd, &key, &value, BPF_ANY)) {
        perror("bpf_map_update_elem");
        close(blocked_fd);
        return 1;
    }

    close(blocked_fd);
    return 0;
}
```

Compile it.

```bash
clang++ -O2 -Wall -std=c++20 filter.cpp -o filter -lbpf
```

Assuming our monitor is still running, start a continuous ping in another terminal.

```bash
ping 127.0.0.1
```

Let's block ICMP.

```bash
sudo ./filter block icmp
```

Wait for a few seconds and allow it again.

```bash
sudo ./filter allow icmp
```

Replies resume as before.

Most of our code is simply parsing command-line arguments. The only new thing here is the last argument to `bpf_map_update_elem()`.

```cpp
bpf_map_update_elem(blocked_fd, &key, &value, BPF_ANY);
```

The fourth argument specifies when the kernel should update an element.

| Flag | Behaviour |
|---|---|
| `BPF_ANY` | Create or update an element |
| `BPF_EXIST` | Update only if the element exists |
| `BPF_NOEXIST` | Create only if the element does not exist |

For `blocked`, we declared a `BPF_MAP_TYPE_ARRAY` map. All elements of an array map already exist when the map is created: they are preallocated and zero-initialised. For this array map, `BPF_ANY` and `BPF_EXIST` both update an existing element and achieve the same result. `BPF_NOEXIST` asks to create an element only if it does not already exist, so it fails for an array map because every valid index already exists.

That equivalence is specific to this array map. For a hash map, for example, `BPF_ANY` can create a missing key while `BPF_EXIST` fails if the key does not exist. [Linux Manual — bpf(2)](https://man7.org/linux/man-pages/man2/bpf.2.html)

---

We now have three programs and two maps. Let's trace how a rule change travels from the CLI to the packet-processing path.

```ai-insert-canvas
Our packet filter

next, previous, restart = buttons(3);

Layout {
    Userspace {
        [monitor]                    [filter]
    }

    horizontal_dashed_boundary();

    Kernel Space {
        [packet_count]               [blocked]

                  [handle_packet]
                        |
                    [XDP Hook]
                        |
                  [Incoming packet]
    }
}

c: 0 {
    Show all components.
    Initialise blocked[1] = 0.
    Initialise packet_count[1] = 0.
}

c: 1 {
    Animate an incoming ICMP packet.
    Invoke handle_packet.

    Increment packet_count[1].
    Read blocked[1].

    Display XDP_PASS.
    Allow packet to continue.
}

c: 2 {
    Animate monitor reading packet_count[1].
    Display the updated counter.
}

c: 3 {
    Display command "./filter block icmp".

    Animate filter writing 1 to blocked[1].
    Highlight the updated entry.

    Dim filter after it exits.
}

c: 4 {
    Animate another incoming ICMP packet.
    Invoke handle_packet.

    Increment packet_count[1].
    Read blocked[1].

    Display XDP_DROP.
    Discard packet.
}

c: 5 {
    Display command "./filter allow icmp".

    Animate filter writing 0 to blocked[1].
}

c: 6 {
    Animate another ICMP packet.
    Increment packet_count[1].

    Display XDP_PASS.
    Allow packet to continue.
}
```

We have three programs.

- `main.bpf.c` inspects packets and decides whether to discard them.
- `main.cpp` loads and attaches our eBPF program and periodically retrieves packet statistics.
- `filter.cpp` modifies the filtering rules.

All three participate in the same two-map design: `main.cpp` reads `packet_count`, `filter.cpp` updates `blocked`, and `handle_packet` uses both maps.

Interestingly, our `filter` program can update a rule and terminate immediately. The rule remains in effect because the map continues to exist inside the kernel.

> [!NOTE]
> Because the monitor pins `blocked`, the map survives when the monitor terminates. Starting a fresh monitor removes the old pin and pins its own map; you can also remove the pin manually using `sudo rm /sys/fs/bpf/blocked`.

---

## Beyond packet filtering

We have spent quite some time inspecting and filtering network packets. All our programs so far have been attached to the XDP hook. Linux provides other hook mechanisms too, so let's leave the packet path and use a tracepoint to count file opens by one process.

| Mechanism | When does our program execute? |
|---|---|
| XDP | When a network interface receives a packet |
| Tracepoint | When the kernel reaches a predefined tracing point |
| Uprobe | When a userspace application executes a probed instruction |

Other mechanisms include kprobes and kretprobes, fentry and fexit, LSM hooks, TC, cgroup hooks and socket filters. You can find the full list in the [Linux Kernel Documentation](https://docs.kernel.org/bpf/libbpf/program_types.html).

### Tracing system calls using tracepoints

A **tracepoint** is a predefined location in the kernel where we can attach tracing programs. Tracepoints are stable instrumentation points defined by the kernel; the syscall tracepoint category exposes events for entering and exiting system calls.

Let's list the available tracepoints.

```bash
sudo cat /sys/kernel/tracing/available_events
```

There are quite a few of them. We are interested in the ones related to opening files.

```bash
sudo grep openat /sys/kernel/tracing/available_events
```

The list includes:

```text
syscalls:sys_enter_openat
syscalls:sys_exit_openat
syscalls:sys_enter_openat2
syscalls:sys_exit_openat2
```

As the names suggest, `sys_enter_openat` is triggered when a process enters the `openat()` system call and `sys_exit_openat` when it exits.

Let's count `openat()` attempts for one target process. Create `open.bpf.c`:

```c
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 1);
    __type(key, __u32);
    __type(value, __u32);
} target_pid SEC(".maps");

struct {
    __uint(type, BPF_MAP_TYPE_ARRAY);
    __uint(max_entries, 1);
    __type(key, __u32);
    __type(value, __u64);
} open_count SEC(".maps");

SEC("tracepoint/syscalls/sys_enter_openat")
int handle_open(void *ctx)
{
    __u32 key = 0;
    __u32 pid = bpf_get_current_pid_tgid() >> 32;
    __u32 *target = bpf_map_lookup_elem(&target_pid, &key);

    if (!target || pid != *target)
        return 0;

    __u64 *count = bpf_map_lookup_elem(&open_count, &key);

    if (count)
        __sync_fetch_and_add(count, 1);

    return 0;
}

char _license[] SEC("license") = "GPL";
```

There are two one-element array maps here. `target_pid` holds the PID that userspace wants to watch, and `open_count` holds the counter. The program reads the current PID, returns early if it does not match the target, and otherwise atomically increments the counter. The verifier requires the `NULL` checks before dereferencing the map values.

The userspace side loads the program, writes the target PID into the map, attaches `handle_open` to `syscalls:sys_enter_openat`, and prints the counter every second. Create `main.cpp`:

```cpp
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void cleanup(struct bpf_object *obj, struct bpf_link *link)
{
    if (link)
        bpf_link__destroy(link);
    if (obj)
        bpf_object__close(obj);
}

int main(int argc, char **argv)
{
    if (argc != 2) {
        fprintf(stderr, "Usage: %s <pid>\n", argv[0]);
        return 1;
    }

    char *end = nullptr;
    unsigned long parsed = strtoul(argv[1], &end, 10);

    if (*argv[1] == '\0' || *end != '\0' || parsed == 0 ||
        parsed > 0xffffffffUL) {
        fprintf(stderr, "Invalid PID: %s\n", argv[1]);
        return 1;
    }

    __u32 target_pid = (__u32)parsed;
    __u32 key = 0;

    struct bpf_object *obj = bpf_object__open_file("open.bpf.o", nullptr);

    if (!obj) {
        fprintf(stderr, "Failed to open BPF object: %s\n", strerror(errno));
        return 1;
    }

    int err = bpf_object__load(obj);

    if (err) {
        fprintf(stderr, "Failed to load BPF object: %s\n", strerror(-err));
        cleanup(obj, nullptr);
        return 1;
    }

    int target_fd = bpf_object__find_map_fd_by_name(obj, "target_pid");

    if (target_fd < 0) {
        fprintf(stderr, "Map 'target_pid' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    int count_fd = bpf_object__find_map_fd_by_name(obj, "open_count");

    if (count_fd < 0) {
        fprintf(stderr, "Map 'open_count' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    if (bpf_map_update_elem(target_fd, &key, &target_pid, BPF_ANY)) {
        perror("bpf_map_update_elem");
        cleanup(obj, nullptr);
        return 1;
    }

    struct bpf_program *prog =
        bpf_object__find_program_by_name(obj, "handle_open");

    if (!prog) {
        fprintf(stderr, "Program 'handle_open' not found: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    struct bpf_link *link =
        bpf_program__attach_tracepoint(prog, "syscalls", "sys_enter_openat");

    if (!link) {
        fprintf(stderr, "Failed to attach tracepoint: %s\n",
                strerror(errno));
        cleanup(obj, nullptr);
        return 1;
    }

    while (1) {
        sleep(1);

        __u64 count;

        if (bpf_map_lookup_elem(count_fd, &key, &count)) {
            perror("bpf_map_lookup_elem");
            cleanup(obj, link);
            return 1;
        }

        printf("PID %u: %llu openat() attempts\n",
               target_pid, (unsigned long long)count);
    }
}
```

`bpf_program__attach_tracepoint()` attaches the program and returns a `struct bpf_link *`. `bpf_link__destroy()` detaches it when we clean up. As with the XDP example, `bpf_object__close(obj)` owns the map file descriptors returned by libbpf.

Compile both files:

```bash
clang -O2 -g -target bpf -c open.bpf.c -o open.bpf.o
clang++ -O2 -Wall -std=c++20 main.cpp -o monitor -lbpf
```

In one terminal, run the process whose opens we want to count:

```bash
python3 -c 'import time
while True:
    open("/etc/hostname").close()
    time.sleep(0.2)' &
pid=$!
```

In another terminal, start the monitor with that PID:

```bash
sudo ./monitor "$pid"
```

The output looks something like this:

```text
PID 12451: 1 openat() attempts
PID 12451: 2 openat() attempts
PID 12451: 3 openat() attempts
```

Stop the monitor with `Ctrl+C`, then stop the Python process with `kill "$pid"`.

> [!NOTE]
> This counts entries into the `openat()` syscall, not successful opens. To count successes, inspect the return value from `sys_exit_openat`. Direct `open` and `creat` syscalls, `openat2()` and file opens performed inside the kernel through other paths are not covered by this tracepoint; they need additional tracepoints or another hook.

### Tracing userspace functions using uprobes

All the events we have attached our programs to so far have occurred inside the kernel. Can we execute an eBPF program whenever a particular function in our own application is called?

Let's try it.

Create a file named `demo.c`.

```c
#include <stdio.h>

__attribute__((noinline))
int add(int a, int b)
{
    return a + b;
}

int main(void)
{
    printf("%d\n", add(10, 20));
    printf("%d\n", add(30, 40));
    printf("%d\n", add(50, 60));

    return 0;
}
```

Compile it and verify that `add` is still a discoverable symbol.

```bash
clang -O2 -g demo.c -o /tmp/demo
llvm-nm /tmp/demo | grep ' add$'
```

The output contains a line ending in `T add`. `__attribute__((noinline))` keeps `add()` as a distinct function even with `-O2`; disabling optimisation alone is not a robust guarantee. Keep the function non-static and do not strip the binary: the uprobe resolves the function by name from the symbol table, so removing that symbol (for example with `strip`) makes name-based attachment fail unless the symbol remains exported in the dynamic symbol table.

Suppose we want to log every call to `add()`, but we don't want to modify `demo.c` or recompile it with any additional instrumentation.

For this purpose, we can use a **uprobe**.

Create another file named `uprobe.bpf.c`.

```c
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

SEC("uprobe//tmp/demo:add")
int handle_add(void *ctx)
{
    bpf_printk("add() was called");

    return 0;
}

char _license[] SEC("license") = "GPL";
```

Compile and attach it.

```bash
clang -O2 -g -target bpf -c uprobe.bpf.c -o uprobe.bpf.o

sudo bpftool prog load uprobe.bpf.o /sys/fs/bpf/add_trace autoattach
```

The `autoattach` keyword requires bpftool 7.1 or newer, and the section-based uprobe format used here is supported by libbpf 1.0+. These examples were checked with bpftool 7.7 and libbpf 1.7. With older tools, load the program without `autoattach` and attach it explicitly instead.

Start reading the tracing buffer.

```bash
sudo cat /sys/kernel/tracing/trace_pipe
```

In another terminal, execute our application.

```bash
/tmp/demo
```

The output contains three entries corresponding to our function calls.

```text
demo-12543 ... bpf_trace_printk: add() was called
demo-12543 ... bpf_trace_printk: add() was called
demo-12543 ... bpf_trace_printk: add() was called
```

The interesting bit here is our section name.

```c
SEC("uprobe//tmp/demo:add")
```

The general format is:

```text
uprobe/<path-to-executable>:<function-name>
```

The double slash is intentional. The second slash belongs to the absolute path `/tmp/demo`. We have essentially asked libbpf to locate the function `add` inside our executable and attach our eBPF program to its entry point.

Notice that our eBPF program still executes **inside the kernel**, even though the event that triggers its execution occurs in userspace.

This is not an ordinary call from `add()`'s C call stack. When `/tmp/demo` reaches the probed instruction in `add()`, execution traps into the kernel. The kernel runs the attached uprobe program there, then returns to userspace so `add()` can continue normally. The userspace function does not call our eBPF program directly; the uprobe attachment makes the kernel invoke it at that instruction.

Remove the pinned link.

```bash
sudo rm /sys/fs/bpf/add_trace
```

---

Regardless of where we attach our programs, most of what we have learnt throughout this article still applies.

We write a program, compile it into eBPF bytecode, load it into the kernel and attach it to an event of interest. We can use maps to maintain state and communicate with userspace.

What changes is **when our program executes, what information it receives and what operations it is permitted to perform**.

## Where do we go from here?

Let's go back to our packet filter. When we ran `./filter block icmp`, we made the decision ourselves. Every IPv4 packet carrying ICMP got the same treatment.

What if we want to let some of those packets through and drop others? The protocol number alone won't tell us which is which. Suppose we have examples of both kinds of traffic. Can we use what we've seen so far to decide what to do with the next packet?

In the next article, we'll train a **Naive Bayes classifier** in userspace. We've already used a map to give our XDP program a set of rules. This time, we'll use maps to share what the classifier has learned and see how our program can use it to choose between `XDP_PASS` and `XDP_DROP`.

---

```ai-instruction-html-begin references
Collapse the references under the summary "References".
```

1. [The Packet Filter — Mogul, Rashid and Accetta, 1987](https://research.google/pubs/the-packet-filter-an-efficient-mechanism-for-user-level-network-code/)
2. [The BSD Packet Filter — McCanne and Jacobson, 1993](https://www.usenix.org/conference/usenix-winter-1993-conference/bsd-packet-filter-new-architecture-user-level-packet)
3. [Tracing filters with BPF — Alexei Starovoitov, 2013](https://lwn.net/Articles/575444/)
4. [BPF syscall, maps, verifier, samples, LLVM — Alexei Starovoitov, 2014](https://lwn.net/Articles/608523/)
5. [Linux Kernel Documentation — Linux Socket Filtering](https://docs.kernel.org/networking/filter.html)
6. [Linux Kernel Documentation — BPF Verifier](https://docs.kernel.org/bpf/verifier.html)
7. [Linux Kernel Documentation — Running BPF programs from userspace](https://docs.kernel.org/bpf/bpf_prog_run.html)
8. [Linux manual — bpf(2)](https://man7.org/linux/man-pages/man2/bpf.2.html)
9. [Cilium — BPF Architecture](https://docs.cilium.io/en/stable/reference-guides/bpf/architecture/)
10. [XDP Program Type Documentation](https://docs.ebpf.io/linux/program-type/BPF_PROG_TYPE_XDP/)
11. [bpftool-prog Documentation](https://github.com/libbpf/bpftool/blob/main/docs/bpftool-prog.rst)
12. [Linux Kernel Documentation — libbpf Overview](https://docs.kernel.org/bpf/libbpf/libbpf_overview.html)
13. [Linux Kernel Documentation — BPF Instruction Set](https://docs.kernel.org/bpf/standardization/instruction-set.html)
14. [Linux Kernel Documentation — BTF](https://docs.kernel.org/bpf/btf.html)
15. [Linux Kernel Documentation — Clang Implementation Notes](https://docs.kernel.org/bpf/clang-notes.html)
16. [eBPF Documentation — Pinning](https://docs.ebpf.io/linux/concepts/pinning/)
17. [Linux Kernel Documentation — Program Types and ELF Sections](https://docs.kernel.org/bpf/libbpf/program_types.html)
18. [Linux Kernel Documentation — Array and Per-CPU Array Maps](https://docs.kernel.org/bpf/map_array.html)
19. [eBPF Documentation — Maps](https://docs.ebpf.io/linux/concepts/maps/)
20. [libbpf — bpf_helpers.h](https://github.com/libbpf/libbpf/blob/master/src/bpf_helpers.h)
21. [BPF map lookup helper](https://docs.ebpf.io/linux/helper-function/bpf_map_lookup_elem/)
22. [bpftool-net documentation](https://github.com/libbpf/bpftool/blob/main/docs/bpftool-net.rst)
23. [Linux Kernel — Event Tracing](https://docs.kernel.org/trace/events.html)
24. [Linux Kernel — Uprobe Tracer](https://docs.kernel.org/trace/uprobetracer.html)
25. [Linux Kernel — Kprobes](https://docs.kernel.org/trace/kprobes.html)
26. [Linux Kernel — Uprobe auto-attachment selftests](https://github.com/torvalds/linux/blob/master/tools/testing/selftests/bpf/progs/test_uprobe_autoattach.c)
27. [eBPF Docs — bpf_trace_printk](https://docs.ebpf.io/linux/helper-function/bpf_trace_printk/)

```ai-instruction-html-end
```
