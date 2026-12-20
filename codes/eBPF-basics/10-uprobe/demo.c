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
