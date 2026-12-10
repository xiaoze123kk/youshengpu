import {it,expect,vi} from 'vitest';
import {LayoutReadiness} from '../../src/application/layout-readiness';

const signal=()=>new AbortController().signal;
it('只有当前session的正式revision>0布局放行，旧session与隐藏rev0无效',async()=>{
 const gate=new LayoutReadiness(),controller=new AbortController(),resolved=vi.fn();
 const ready=gate.begin('current',controller.signal);void ready.then(resolved);
 gate.accept({sessionId:'old',revision:2});gate.accept({sessionId:'current',revision:0});
 for(const revision of [-1,.5,NaN,Infinity])gate.accept({sessionId:'current',revision});
 await Promise.resolve();expect(resolved).not.toHaveBeenCalled();
 gate.accept({sessionId:'current',revision:1});await expect(ready).resolves.toBeUndefined();expect(resolved).toHaveBeenCalledOnce();
 gate.accept({sessionId:'current',revision:2});gate.fail('current',new Error('late'));gate.cancel();
});
it('正式排版失败拒绝当前等待并保留Error，旧session失败不影响新会话',async()=>{
 const gate=new LayoutReadiness(),ready=gate.begin('current',signal()),error=new Error('最新正式尺寸排版失败');
 const assertion=expect(ready).rejects.toBe(error);gate.fail('old',new Error('旧错误'));gate.fail('current',error);await assertion;
 const next=gate.begin('next',signal()),nextAssertion=expect(next).rejects.toThrow('明确失败');gate.fail('next','明确失败');await nextAssertion;
 const last=gate.begin('last',signal()),lastAssertion=expect(last).rejects.toThrow('排版失败');gate.fail('last',{});await lastAssertion;
 gate.fail('last',new Error('no pending'));
});
it('新begin取消前一等待，旧abort和旧accept不能结束新等待',async()=>{
 const gate=new LayoutReadiness(),firstController=new AbortController(),secondController=new AbortController();
 const oldListener=vi.spyOn(firstController.signal,'addEventListener');
 const first=gate.begin('first',firstController.signal),firstAssertion=expect(first).rejects.toThrow('取消');
 const queuedAbort=oldListener.mock.calls[0][1] as ()=>void;
 const second=gate.begin('second',secondController.signal);await firstAssertion;firstController.abort();queuedAbort();gate.accept({sessionId:'first',revision:1});
 const resolved=vi.fn();void second.then(resolved);await Promise.resolve();expect(resolved).not.toHaveBeenCalled();
 gate.accept({sessionId:'second',revision:3});await expect(second).resolves.toBeUndefined();
});
it('abort/cancel清理监听并拒绝，已abort信号不能开始等待',async()=>{
 const gate=new LayoutReadiness(),controller=new AbortController(),remove=vi.spyOn(controller.signal,'removeEventListener');
 const pending=gate.begin('aborted',controller.signal),assertion=expect(pending).rejects.toThrow('取消');controller.abort();await assertion;expect(remove).toHaveBeenCalledWith('abort',expect.any(Function));
 await expect(gate.begin('already-aborted',controller.signal)).rejects.toThrow('取消');
 const cancelledController=new AbortController(),cancelRemove=vi.spyOn(cancelledController.signal,'removeEventListener');
 const cancelled=gate.begin('cancelled',cancelledController.signal),cancelAssertion=expect(cancelled).rejects.toThrow('取消');gate.cancel();await cancelAssertion;expect(cancelRemove).toHaveBeenCalledWith('abort',expect.any(Function));
 gate.cancel();
});
it('accept/fail也移除abort监听，dispose拒绝待定和以后begin且不再放行',async()=>{
 const gate=new LayoutReadiness(),acceptedController=new AbortController(),removeAccepted=vi.spyOn(acceptedController.signal,'removeEventListener');
 const accepted=gate.begin('accepted',acceptedController.signal);gate.accept({sessionId:'accepted',revision:2});await accepted;expect(removeAccepted).toHaveBeenCalledWith('abort',expect.any(Function));
 const failedController=new AbortController(),removeFailed=vi.spyOn(failedController.signal,'removeEventListener'),failed=gate.begin('failed',failedController.signal),failedAssertion=expect(failed).rejects.toThrow('失败');
 gate.fail('failed',new Error('失败'));await failedAssertion;expect(removeFailed).toHaveBeenCalledWith('abort',expect.any(Function));
 const pending=gate.begin('disposing',signal()),assertion=expect(pending).rejects.toThrow('释放');gate.dispose();await assertion;
 gate.accept({sessionId:'disposing',revision:4});gate.fail('disposing','late');gate.dispose();await expect(gate.begin('new',signal())).rejects.toThrow('释放');
});
it('begin前的旧布局不缓存，后续正常begin仍等待自己的新正式布局',async()=>{
 const gate=new LayoutReadiness();gate.accept({sessionId:'same',revision:8});gate.cancel();
 const ready=gate.begin('same',signal()),resolved=vi.fn();void ready.then(resolved);await Promise.resolve();expect(resolved).not.toHaveBeenCalled();
 gate.accept({sessionId:'same',revision:1});await ready;
});
