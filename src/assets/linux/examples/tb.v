`timescale 1ns/1ns
module tb;
  reg clk = 0, reset = 1;
  wire [3:0] count;
  counter dut(clk, reset, count);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("counter.vcd");
    $dumpvars(0, tb);
    #10 reset = 0;
    #170;
    if (count !== 1) $fatal(1, "counter mismatch");
    $display("PASS count=%d", count);
    $finish;
  end
endmodule
