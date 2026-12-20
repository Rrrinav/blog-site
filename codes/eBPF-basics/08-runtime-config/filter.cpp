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
