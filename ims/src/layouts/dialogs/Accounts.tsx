import { Icon } from '../../components/icons/Icon'
import type { DialogProps } from '../ShellDialogs'
import { useWorkspace } from '../../features/supervision/stores/workspace'
export function Accounts({ context, close }: DialogProps) {
  const { select, current } = useWorkspace()
  return (
    <>
      <p className="muted">
        切换后按所选岗位限制办理操作，所有岗位可查看演示记录。演示管理员可走通完整流程。
      </p>
      <div className="rolelist">
        {context.data.users
          .filter((u) => u.status === '启用')
          .map((user) => (
            <button
              type="button"
              key={user.id}
              className={'btn ' + (current?.account === user.account ? 'primary' : '')}
              onClick={() => {
                select(user)
                close()
              }}
            >
              <Icon name={current?.account === user.account ? 'CheckCircle2' : 'UserRound'} />
              <span>
                {user.role}
                {user.role !== user.name && <small>{user.name}</small>}
              </span>
            </button>
          ))}
      </div>
    </>
  )
}
