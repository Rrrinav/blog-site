#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <errno.h>
#include <linux/if_link.h>
#include <net/if.h>
#include <netinet/in.h>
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

    for (auto &protocol : protocols) {
        if (bpf_map_lookup_elem(map_fd, &protocol.key,
                                &protocol.previous_count)) {
            perror("bpf_map_lookup_elem");
            cleanup(obj, link_fd);
            return 1;
        }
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
}
