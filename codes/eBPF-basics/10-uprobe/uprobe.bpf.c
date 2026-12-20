#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

SEC("uprobe//tmp/demo:add")
int handle_add(void *ctx)
{
    bpf_printk("add() was called");

    return 0;
}

char _license[] SEC("license") = "GPL";
